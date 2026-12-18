package chess

import (
	"math"
	"time"
)

// CharacterRatings maps Tempo bot IDs to their fixed ratings (matching src/content/characters.ts).
var CharacterRatings = map[string]int{
	"pip":     250,
	"mo":      400,
	"biscuit": 600,
	"juniper": 900,
	"rosa":    1200,
	"bruno":   1600,
	"sable":   2000,
	"sage":    2400,
}

const (
	glickoScale = 173.7178
	glickoTau   = 0.5
	glickoEps   = 0.000001

	PuzzleRD      = 75.0
	ArenaRD       = 100.0
	BotRD         = 50.0
	slowFloor     = 0.35
	slowAfter     = 4.0
	hintScore     = 0.25
	partialMax    = 0.2
)

var rdPerDay = math.Sqrt((350.0*350.0 - 50.0*50.0) / 365.0)

// RatingState represents a player's Glicko-2 state.
type RatingState struct {
	Value     int
	RD        float64
	Vol       float64
	Best      int
	UpdatedAt time.Time
}

// AgedRD grows rating deviation while a player is away.
func AgedRD(rd, days float64) float64 {
	if days < 0 {
		days = 0
	}
	return math.Min(350.0, math.Sqrt(rd*rd+rdPerDay*rdPerDay*days))
}

// Glicko2 updates a RatingState after one rated game/puzzle/arena round.
// Mirrors src/lib/rating.ts exactly.
func Glicko2(r RatingState, oppRating int, oppRD, score float64, now time.Time) RatingState {
	mu := (float64(r.Value) - 1500.0) / glickoScale
	days := 0.0
	if !r.UpdatedAt.IsZero() {
		days = now.Sub(r.UpdatedAt).Hours() / 24.0
	}
	phi := AgedRD(r.RD, days) / glickoScale
	muJ := (float64(oppRating) - 1500.0) / glickoScale
	phiJ := oppRD / glickoScale

	g := 1.0 / math.Sqrt(1.0+(3.0*phiJ*phiJ)/(math.Pi*math.Pi))
	e := 1.0 / (1.0 + math.Exp(-g*(mu-muJ)))
	v := 1.0 / (g * g * e * (1.0 - e))
	delta := v * g * (score - e)

	// New volatility via Illinois algorithm
	a := math.Log(r.Vol * r.Vol)
	f := func(x float64) float64 {
		ex := math.Exp(x)
		denom := phi*phi + v + ex
		return (ex*(delta*delta-phi*phi-v-ex))/(2.0*denom*denom) - (x-a)/(glickoTau*glickoTau)
	}
	A := a
	var B float64
	if delta*delta > phi*phi+v {
		B = math.Log(delta*delta - phi*phi - v)
	} else {
		k := 1.0
		for f(a-k*glickoTau) < 0 {
			k++
		}
		B = a - k*glickoTau
	}
	fA, fB := f(A), f(B)
	for i := 0; i < 100 && math.Abs(B-A) > glickoEps; i++ {
		C := A + ((A-B)*fA)/(fB-fA)
		fC := f(C)
		if fC*fB <= 0 {
			A = B
			fA = fB
		} else {
			fA /= 2.0
		}
		B = C
		fB = fC
	}
	vol := math.Exp(A / 2.0)

	phiStar := math.Sqrt(phi*phi + vol*vol)
	phiNew := 1.0 / math.Sqrt(1.0/(phiStar*phiStar)+1.0/v)
	muNew := mu + phiNew*phiNew*g*(score-e)

	val := int(math.Round(muNew*glickoScale + 1500.0))
	if val < 100 {
		val = 100
	}
	rd := math.Max(30.0, math.Min(350.0, phiNew*glickoScale))
	best := r.Best
	if val > best {
		best = val
	}
	return RatingState{
		Value:     val,
		RD:        rd,
		Vol:       vol,
		Best:      best,
		UpdatedAt: now,
	}
}

// PuzzleTargetSeconds mirrors src/lib/puzzleRating.ts targetSeconds.
func PuzzleTargetSeconds(puzzleRating, movesCount int) float64 {
	playerMoves := movesCount / 2
	if playerMoves < 1 {
		playerMoves = 1
	}
	level := math.Min(1.6, math.Max(0.7, float64(puzzleRating)/1500.0))
	return math.Round((10.0 + 12.0*float64(playerMoves)) * level)
}

// PuzzleScore computes the 0..1 Glicko-2 score for a puzzle attempt.
func PuzzleScore(puzzleRating, movesCount int, solved, usedHint bool, seconds, correctMoves int) float64 {
	playerMoves := movesCount / 2
	if playerMoves < 1 {
		playerMoves = 1
	}
	if !solved {
		if usedHint {
			return 0
		}
		return partialMax * math.Min(1.0, float64(correctMoves)/float64(playerMoves))
	}
	if usedHint {
		return hintScore
	}
	tSec := PuzzleTargetSeconds(puzzleRating, movesCount)
	if float64(seconds) <= tSec {
		return 1.0
	}
	over := math.Min(1.0, (float64(seconds)-tSec)/((slowAfter-1.0)*tSec))
	return 1.0 - over*(1.0-slowFloor)
}

// RatePuzzle updates a player's puzzle Glicko-2 rating.
func RatePuzzle(r RatingState, puzzleRating, movesCount int, solved, usedHint bool, seconds, correctMoves int, now time.Time) RatingState {
	score := PuzzleScore(puzzleRating, movesCount, solved, usedHint, seconds, correctMoves)
	return Glicko2(r, puzzleRating, PuzzleRD, score, now)
}
