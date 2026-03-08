# ai-mcp-servers

Claude Code에서 Codex CLI / Gemini CLI를 서브에이전트로 사용하기 위한 경량 MCP 서버.

## 사전 요구사항

- [Codex CLI](https://github.com/openai/codex) 설치 및 로그인 완료
- [Gemini CLI](https://github.com/google-gemini/gemini-cli) 설치 및 로그인 완료
- Node.js 20+

## 설치

```bash
git clone https://github.com/<your-username>/ai-mcp-servers.git
cd ai-mcp-servers

# codex-mcp
cd codex-mcp && npm install && npm run build && cd ..

# gemini-mcp
cd gemini-mcp && npm install && npm run build && cd ..
```

## Claude Code에 등록

```bash
claude mcp add codex-mcp -s user -- node /absolute/path/to/ai-mcp-servers/codex-mcp/dist/index.js
claude mcp add gemini-mcp -s user -- node /absolute/path/to/ai-mcp-servers/gemini-mcp/dist/index.js
```

Claude Code 재시작 후 사용 가능.

## 사용법

### 기본 호출

```
mcp__codex-mcp__codex(prompt: "이 코드를 리뷰해줘")
mcp__gemini-mcp__gemini(prompt: "이 함수를 설명해줘")
```

### 작업 디렉토리 지정 (파일 접근)

```
mcp__codex-mcp__codex(prompt: "src/index.ts를 읽고 분석해", workingDirectory: "/path/to/project")
```

### 멀티턴 대화

```
# 1. 첫 호출 → sessionId 반환
mcp__gemini-mcp__gemini(prompt: "내 이름은 재민이야")
# 응답: ... [model: gemini-3.1-pro-preview | sessionId: abc-123]

# 2. sessionId로 대화 이어가기
mcp__gemini-mcp__gemini(prompt: "내 이름이 뭐였지?", sessionId: "abc-123")
# 응답: 재민 님입니다.
```

## 모델 설정

MCP 서버는 모델을 직접 관리하지 않습니다. 각 CLI의 설정 파일에서 변경:

- **Codex**: `~/.codex/config.toml` → `model = "gpt-5.4"`
- **Gemini**: `~/.gemini/settings.json` → `"model": {"name": "gemini-3.1-pro-preview"}`

## 구조

```
ai-mcp-servers/
├── codex-mcp/          # Codex CLI 래퍼 (~100줄)
│   ├── src/index.ts
│   ├── package.json
│   └── tsconfig.json
└── gemini-mcp/         # Gemini CLI 래퍼 (~100줄)
    ├── src/index.ts
    ├── package.json
    └── tsconfig.json
```

## 설계 원칙

- **극단적 단순함**: 도구 1개, 파라미터 3개 (prompt, workingDirectory, sessionId)
- **CLI config 위임**: 모델 선택, 인증 등은 각 CLI가 관리
- **Stateless**: 세션 ID를 저장하지 않고 caller가 관리
- **자동 승인**: Codex `--full-auto`, Gemini `-y` 하드코딩 (서브에이전트 용도)
