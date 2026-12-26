package ai

import (
	"regexp"
	"strings"
)

var (
	squareRe   = regexp.MustCompile(`\b[a-h][1-8]\b`)
	sanMoveRe  = regexp.MustCompile(`\b(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|[a-h]x[a-h][1-8](?:=[QRBN])?[+#]?)\b`)
	signedRe   = regexp.MustCompile(`(?:^|[\s(])([+-]\d+)\b`)
	markdownRe = regexp.MustCompile("[*`_]+|(?m)^#+\\s*")
)

// CleanPlainText removes markdown formatting (asterisks, backticks, headings) and trims whitespace.
func CleanPlainText(raw string) string {
	s := markdownRe.ReplaceAllString(raw, "")
	s = strings.Join(strings.Fields(s), " ")
	return strings.TrimSpace(s)
}

// VerifySentence checks that every square, SAN move, and signed point number in `candidate`
// is grounded in `allowedFacts`. If anything looks invented (or empty/too long), it returns `fallback`.
func VerifySentence(candidate, allowedFacts, fallback string) string {
	clean := CleanPlainText(candidate)
	if clean == "" || len(strings.Fields(clean)) > 36 {
		return fallback
	}

	allowedSquares := map[string]struct{}{}
	for _, sq := range squareRe.FindAllString(allowedFacts, -1) {
		allowedSquares[sq] = struct{}{}
	}
	for _, sq := range squareRe.FindAllString(clean, -1) {
		if _, ok := allowedSquares[sq]; !ok {
			return fallback
		}
	}

	allowedMoves := map[string]struct{}{}
	for _, mv := range sanMoveRe.FindAllString(allowedFacts, -1) {
		allowedMoves[strings.TrimRight(mv, "+#")] = struct{}{}
	}
	for _, mv := range sanMoveRe.FindAllString(clean, -1) {
		if _, ok := allowedMoves[strings.TrimRight(mv, "+#")]; !ok {
			return fallback
		}
	}

	allowedNums := map[string]struct{}{}
	for _, m := range signedRe.FindAllStringSubmatch(allowedFacts, -1) {
		allowedNums[m[1]] = struct{}{}
	}
	for _, m := range signedRe.FindAllStringSubmatch(clean, -1) {
		if _, ok := allowedNums[m[1]]; !ok {
			return fallback
		}
	}

	return clean
}

// VerifyWalkthrough verifies every sentence of the AI output against the engine facts,
// swapping any ungrounded sentence with its ready-made deterministic fallback.
func VerifyWalkthrough(req WalkthroughRequest, raw WalkthroughCopy) WalkthroughCopy {
	allFacts := buildWalkthroughFacts(req)
	out := WalkthroughCopy{
		Idea:    VerifySentence(raw.Idea, allFacts, req.FallbackIdea),
		Moves:   make([]string, len(req.Moves)),
		WhatIfs: make([]string, len(req.WhatIfs)),
	}
	for i, mv := range req.Moves {
		var cand string
		if i < len(raw.Moves) {
			cand = raw.Moves[i]
		}
		out.Moves[i] = VerifySentence(cand, allFacts+" "+mv.Facts, mv.Fallback)
	}
	for i, wi := range req.WhatIfs {
		var cand string
		if i < len(raw.WhatIfs) {
			cand = raw.WhatIfs[i]
		}
		out.WhatIfs[i] = VerifySentence(cand, allFacts+" "+wi.Question+" "+wi.Facts, wi.Fallback)
	}
	return out
}
