// Package ai provides an optional LLM chess coach backed by Gemini AI Studio
// (default) or any OpenAI-compatible provider (Groq, OpenRouter, OpenAI).
// The client always grounds the prompt with exact FEN, solution SAN, themes,
// and browser-computed Stockfish lines so the model explains verified tactics
// rather than hallucinating chess moves.
package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/sophia/tempo-chess/backend/internal/config"
)

var (
	ErrDisabled = errors.New("ai coach is not configured")
	ErrUpstream = errors.New("ai provider request failed")
)

type EngineLine struct {
	Label string `json:"label"`
	Eval  string `json:"eval"`
	PV    string `json:"pv"`
}

type Turn struct {
	Role string `json:"role"` // "user" | "assistant"
	Text string `json:"text"`
}

type ExplainRequest struct {
	PuzzleID      string       `json:"puzzleId"`
	FEN           string       `json:"fen"`
	Side          string       `json:"side"` // "w" | "b"
	Rating        int          `json:"rating"`
	Themes        []string     `json:"themes"`
	SetupMove     string       `json:"setupMove"`
	Solution      []string     `json:"solution"`
	WrongMoves    []string     `json:"wrongMoves"`
	BoardPieces   string       `json:"boardPieces"`
	SolutionSteps []string     `json:"solutionSteps"`
	EngineLines   []EngineLine `json:"engineLines"`
	Lang          string       `json:"lang"` // "pt" | "en"
	History       []Turn       `json:"history"`
	Question      string       `json:"question"`
}

type Client struct {
	provider   string
	apiKey     string
	model      string
	baseURL    string
	httpClient *http.Client
}

func NewClient(cfg *config.Config) *Client {
	provider := strings.ToLower(strings.TrimSpace(cfg.AIProvider))
	if provider == "" {
		provider = "gemini"
	}
	model := strings.TrimSpace(cfg.AIModel)
	baseURL := strings.TrimRight(strings.TrimSpace(cfg.AIBaseURL), "/")

	switch provider {
	case "groq":
		if model == "" {
			model = "llama-3.3-70b-versatile"
		}
		if baseURL == "" {
			baseURL = "https://api.groq.com/openai/v1"
		}
	case "openrouter":
		if model == "" {
			model = "google/gemini-2.5-flash:free"
		}
		if baseURL == "" {
			baseURL = "https://openrouter.ai/api/v1"
		}
	case "openai":
		if model == "" {
			model = "gpt-4o-mini"
		}
		if baseURL == "" {
			baseURL = "https://api.openai.com/v1"
		}
	default:
		provider = "gemini"
		if model == "" {
			model = "gemini-flash-latest"
		}
		model = strings.TrimPrefix(model, "models/")
		if baseURL == "" {
			baseURL = "https://generativelanguage.googleapis.com/v1beta"
		}
	}

	return &Client{
		provider: provider,
		apiKey:   strings.TrimSpace(cfg.AIAPIKey),
		model:    model,
		baseURL:  baseURL,
		httpClient: &http.Client{
			Timeout: 25 * time.Second,
		},
	}
}

func (c *Client) Enabled() bool {
	return c != nil && c.apiKey != ""
}

func (c *Client) Explain(ctx context.Context, req ExplainRequest) (string, error) {
	if !c.Enabled() {
		return "", ErrDisabled
	}
	sys := buildSystemPrompt(req.Lang)
	contextBlock := buildPuzzleContext(req)

	if c.provider == "gemini" {
		return c.callGemini(ctx, sys, contextBlock, req.History, req.Question, req.Lang)
	}
	return c.callOpenAICompat(ctx, sys, contextBlock, req.History, req.Question, req.Lang)
}

func buildSystemPrompt(lang string) string {
	if lang == "pt" {
		return `Você é Otto, o treinador de xadrez do Tempo. Explique o problema tático de forma clara, curta e didática em português do Brasil.

Regras obrigatórias:
- Confie ESTRITAMENTE na lista de peças no tabuleiro, nos detalhes verificados dos lances, nos temas e nas linhas do Stockfish fornecidos. Nunca invente peças, casas ou variantes não verificadas.
- Foque especialmente em explicar POR QUE o primeiro lance da solução funciona (qual ameaça cria, que peça desvia/sobrecarrega/atrai, e o que acontece se o adversário aceitar ou recusar).
- Se o jogador tentou algum lance errado e houver refutação do Stockfish, explique brevemente por que a tentativa dele falhou.
- Seja direto: 2 a 4 parágrafos curtos ou tópicos objetivos. Use notação algébrica clara.`
	}
	return `You are Otto, Tempo's chess coach. Explain the tactical puzzle clearly, concisely, and helpfully in English.

Strict rules:
- Rely STRICTLY on the explicit piece list, verified move-by-move breakdown, themes, and Stockfish engine lines provided. Never invent pieces, squares, or unverified lines.
- Focus especially on WHY the first move of the solution works (what threat it creates, what it deflects/attracts/pins, and what happens if the opponent accepts or declines).
- If the player tried a wrong move and a Stockfish refutation is provided, briefly explain why their try failed.
- Stay concise: 2 to 4 short paragraphs or bullet points using clear algebraic notation.`
}

func buildPuzzleContext(req ExplainRequest) string {
	var b strings.Builder
	sideName := "White"
	if req.Side == "b" {
		sideName = "Black"
	}
	if req.Lang == "pt" {
		if req.Side == "b" {
			sideName = "Pretas"
		} else {
			sideName = "Brancas"
		}
	}

	fmt.Fprintf(&b, "Puzzle ID: #%s\n", req.PuzzleID)
	if req.Rating > 0 {
		fmt.Fprintf(&b, "Rating: %d\n", req.Rating)
	}
	fmt.Fprintf(&b, "Side to move: %s\n", sideName)
	fmt.Fprintf(&b, "FEN (player's turn): %s\n", req.FEN)
	if req.BoardPieces != "" {
		fmt.Fprintf(&b, "Verified pieces on board: %s\n", req.BoardPieces)
	}
	if req.SetupMove != "" {
		fmt.Fprintf(&b, "Opponent's last move: %s\n", req.SetupMove)
	}
	if len(req.Solution) > 0 {
		fmt.Fprintf(&b, "Official solution (SAN): %s\n", strings.Join(req.Solution, " "))
	}
	if len(req.SolutionSteps) > 0 {
		b.WriteString("Verified move-by-move breakdown:\n")
		for _, st := range req.SolutionSteps {
			fmt.Fprintf(&b, "- %s\n", st)
		}
	}
	if len(req.Themes) > 0 {
		fmt.Fprintf(&b, "Tactical themes: %s\n", strings.Join(req.Themes, ", "))
	}
	if len(req.WrongMoves) > 0 {
		fmt.Fprintf(&b, "Player's wrong attempt(s): %s\n", strings.Join(req.WrongMoves, ", "))
	}
	if len(req.EngineLines) > 0 {
		b.WriteString("Stockfish verification:\n")
		for _, line := range req.EngineLines {
			fmt.Fprintf(&b, "- %s (%s): %s\n", line.Label, line.Eval, line.PV)
		}
	}
	return b.String()
}

func defaultQuestion(lang string) string {
	if lang == "pt" {
		return "Explique por que o primeiro lance da solução é o melhor e qual é a ideia tática principal deste problema."
	}
	return "Explain why the first move of the solution works and what the main tactical idea of this puzzle is."
}

type geminiPart struct {
	Text string `json:"text"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiRequest struct {
	SystemInstruction *geminiContent `json:"system_instruction,omitempty"`
	Contents          []geminiContent `json:"contents"`
	GenerationConfig  struct {
		Temperature     float64 `json:"temperature"`
		MaxOutputTokens int     `json:"maxOutputTokens"`
	} `json:"generationConfig"`
}

type geminiResponse struct {
	Candidates []struct {
		Content struct {
			Parts []geminiPart `json:"parts"`
		} `json:"content"`
	} `json:"candidates"`
	Error *struct {
		Message string `json:"message"`
	} `json:"error,omitempty"`
}

func (c *Client) callGemini(ctx context.Context, sys, contextBlock string, history []Turn, question, lang string) (string, error) {
	q := strings.TrimSpace(question)
	if q == "" {
		q = defaultQuestion(lang)
	}

	contents := make([]geminiContent, 0, len(history)+1)
	if len(history) == 0 {
		contents = append(contents, geminiContent{
			Role:  "user",
			Parts: []geminiPart{{Text: contextBlock + "\n" + q}},
		})
	} else {
		for i, turn := range history {
			role := "user"
			if turn.Role == "assistant" {
				role = "model"
			}
			txt := turn.Text
			if i == 0 && role == "user" {
				txt = contextBlock + "\n" + txt
			}
			contents = append(contents, geminiContent{
				Role:  role,
				Parts: []geminiPart{{Text: txt}},
			})
		}
		contents = append(contents, geminiContent{
			Role:  "user",
			Parts: []geminiPart{{Text: q}},
		})
	}

	payload := geminiRequest{
		SystemInstruction: &geminiContent{Parts: []geminiPart{{Text: sys}}},
		Contents:          contents,
	}
	payload.GenerationConfig.Temperature = 0.35
	payload.GenerationConfig.MaxOutputTokens = 700

	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}

	endpoint := fmt.Sprintf("%s/models/%s:generateContent", c.baseURL, c.model)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("x-goog-api-key", c.apiKey)

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("%w: model=%s status=%d body=%s", ErrUpstream, c.model, resp.StatusCode, compactBody(raw))
	}

	var parsed geminiResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("%w: decode: %v", ErrUpstream, err)
	}
	if len(parsed.Candidates) == 0 || len(parsed.Candidates[0].Content.Parts) == 0 {
		return "", fmt.Errorf("%w: empty response", ErrUpstream)
	}
	var out strings.Builder
	for _, p := range parsed.Candidates[0].Content.Parts {
		out.WriteString(p.Text)
	}
	reply := strings.TrimSpace(out.String())
	if reply == "" {
		return "", fmt.Errorf("%w: empty reply", ErrUpstream)
	}
	return reply, nil
}

type openAIMsg struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type openAIRequest struct {
	Model       string      `json:"model"`
	Messages    []openAIMsg `json:"messages"`
	Temperature float64     `json:"temperature"`
	MaxTokens   int         `json:"max_tokens"`
}

type openAIResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
}

func (c *Client) callOpenAICompat(ctx context.Context, sys, contextBlock string, history []Turn, question, lang string) (string, error) {
	q := strings.TrimSpace(question)
	if q == "" {
		q = defaultQuestion(lang)
	}

	msgs := make([]openAIMsg, 0, len(history)+2)
	msgs = append(msgs, openAIMsg{Role: "system", Content: sys + "\n\n" + contextBlock})
	for _, turn := range history {
		role := "user"
		if turn.Role == "assistant" {
			role = "assistant"
		}
		msgs = append(msgs, openAIMsg{Role: role, Content: turn.Text})
	}
	msgs = append(msgs, openAIMsg{Role: "user", Content: q})

	payload := openAIRequest{
		Model:       c.model,
		Messages:    msgs,
		Temperature: 0.35,
		MaxTokens:   700,
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}

	endpoint := c.baseURL + "/chat/completions"
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Authorization", "Bearer "+c.apiKey)

	resp, err := c.httpClient.Do(httpReq)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()

	raw, err := io.ReadAll(io.LimitReader(resp.Body, 256<<10))
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("%w: model=%s status=%d body=%s", ErrUpstream, c.model, resp.StatusCode, compactBody(raw))
	}

	var parsed openAIResponse
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return "", fmt.Errorf("%w: decode: %v", ErrUpstream, err)
	}
	if len(parsed.Choices) == 0 {
		return "", fmt.Errorf("%w: empty choices", ErrUpstream)
	}
	reply := strings.TrimSpace(parsed.Choices[0].Message.Content)
	if reply == "" {
		return "", fmt.Errorf("%w: empty reply", ErrUpstream)
	}
	return reply, nil
}

func compactBody(raw []byte) string {
	s := strings.Join(strings.Fields(string(raw)), " ")
	if len(s) > 240 {
		return s[:240] + "…"
	}
	return s
}
