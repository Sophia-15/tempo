package chess

import (
	"math"
	"time"
)

// FSRS-5 spaced repetition for opening lines (mirrors src/lib/fsrs.ts).
var fsrsW = [19]float64{
	0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575,
	0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
}

const (
	fsrsDecay     = -0.5
	fsrsFactor    = 19.0 / 81.0
	fsrsRetention = 0.9
	fsrsMaxDays   = 365
)

// SRSCard mirrors src/lib/fsrs.ts Card.
type SRSCard struct {
	S          float64 `json:"s"`
	D          float64 `json:"d"`
	Due        string  `json:"due"`
	Last       string  `json:"last"`
	Reps       int     `json:"reps"`
	Lapses     int     `json:"lapses"`
	LastResult string  `json:"lastResult"`
}

func clampD(d float64) float64 {
	return math.Min(10.0, math.Max(1.0, d))
}

func initD(grade int) float64 {
	return clampD(fsrsW[4] - math.Exp(fsrsW[5]*float64(grade-1)) + 1.0)
}

func retrievability(tDays, s float64) float64 {
	return math.Pow(1.0+fsrsFactor*tDays/s, fsrsDecay)
}

func fsrsInterval(s float64) int {
	days := int(math.Round((s / fsrsFactor) * (math.Pow(fsrsRetention, 1.0/fsrsDecay) - 1.0)))
	if days < 1 {
		return 1
	}
	if days > fsrsMaxDays {
		return fsrsMaxDays
	}
	return days
}

// ScheduleFSRS schedules an opening line card after a review with grade 1..4 (again, hard, good, easy).
func ScheduleFSRS(card *SRSCard, grade int, now time.Time) SRSCard {
	if grade < 1 {
		grade = 1
	}
	if grade > 4 {
		grade = 4
	}
	today := now.Format("2006-01-02")

	var s, d float64
	if card == nil {
		s = fsrsW[grade-1]
		d = initD(grade)
	} else {
		tDays := float64(DaysBetween(card.Last, today))
		delta := -fsrsW[6] * float64(grade-3)
		dNext := card.D + delta*((10.0-card.D)/9.0)
		d = clampD(fsrsW[7]*initD(4) + (1.0-fsrsW[7])*dNext)

		if tDays == 0 {
			s = card.S * math.Exp(fsrsW[17]*(float64(grade-3)+fsrsW[18]))
		} else {
			r := retrievability(tDays, card.S)
			if grade == 1 {
				s = math.Min(card.S, fsrsW[11]*math.Pow(card.D, -fsrsW[12])*(math.Pow(card.S+1.0, fsrsW[13])-1.0)*math.Exp(fsrsW[14]*(1.0-r)))
			} else {
				hard := 1.0
				if grade == 2 {
					hard = fsrsW[15]
				}
				easy := 1.0
				if grade == 4 {
					easy = fsrsW[16]
				}
				s = card.S * (math.Exp(fsrsW[8])*(11.0-card.D)*math.Pow(card.S, -fsrsW[9])*(math.Exp(fsrsW[10]*(1.0-r))-1.0)*hard*easy + 1.0)
			}
		}
	}
	if s < 0.1 {
		s = 0.1
	}

	addDays := 1
	if grade != 1 {
		addDays = fsrsInterval(s)
	}
	dueDate := now.AddDate(0, 0, addDays).Format("2006-01-02")

	reps := 1
	lapses := 0
	if card != nil {
		reps = card.Reps + 1
		lapses = card.Lapses
		if grade == 1 {
			lapses++
		}
	}
	lastRes := "pass"
	if grade == 1 {
		lastRes = "fail"
	}

	return SRSCard{
		S:          s,
		D:          d,
		Due:        dueDate,
		Last:       today,
		Reps:       reps,
		Lapses:     lapses,
		LastResult: lastRes,
	}
}
