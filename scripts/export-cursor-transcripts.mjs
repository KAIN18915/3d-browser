/**
 * Cursor agent-transcripts (.jsonl) → Markdown for other AI tools.
 * Usage: node scripts/export-cursor-transcripts.mjs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..');
const transcriptsDir =
  process.env.CURSOR_TRANSCRIPTS_DIR ??
  path.join(
    process.env.USERPROFILE ?? '',
    '.cursor',
    'projects',
    'c-Users-minec-OneDrive-Kyoto-University-programming-3d-browser',
    'agent-transcripts'
  );
const outDir = path.join(projectRoot, 'docs', 'ai-conversations');

function extractUserQuery(text) {
  const m = text.match(/<user_query>\s*([\s\S]*?)\s*<\/user_query>/);
  if (m) return m[1].trim();
  if (text.includes('<user_query>')) return text.replace(/[\s\S]*<user_query>\s*/, '').trim();
  return null;
}

function stripCursorNoise(text) {
  let t = text;
  t = t.replace(/<external_links>[\s\S]*?<\/external_links>\s*/g, '');
  t = t.replace(/<open_and_recently_viewed_files>[\s\S]*?<\/open_and_recently_viewed_files>\s*/g, '');
  t = t.replace(/<git_status>[\s\S]*?<\/git_status>\s*/g, '');
  t = t.replace(/<agent_transcripts>[\s\S]*?<\/agent_transcripts>\s*/g, '');
  t = t.replace(/<agent_skills>[\s\S]*?<\/agent_skills>\s*/g, '');
  t = t.replace(/<mcp_file_system>[\s\S]*?<\/mcp_file_system>\s*/g, '');
  t = t.replace(/<user_info>[\s\S]*?<\/user_info>\s*/g, '');
  t = t.replace(/<rules>[\s\S]*?<\/rules>\s*/g, '');
  t = t.replace(/<user_rules>[\s\S]*?<\/user_rules>\s*/g, '');
  return t.trim();
}

function contentBlocksToText(content) {
  if (!Array.isArray(content)) return String(content ?? '');
  const parts = [];
  for (const block of content) {
    if (block.type === 'text' && block.text) {
      parts.push(block.text);
    } else if (block.type === 'tool_use') {
      const name = block.name ?? 'tool';
      const input = block.input ? JSON.stringify(block.input, null, 2) : '';
      parts.push(`\n> **Tool:** \`${name}\`\n${input ? `\n\`\`\`json\n${input.slice(0, 2000)}${input.length > 2000 ? '\n... (truncated)' : ''}\n\`\`\`\n` : ''}`);
    }
  }
  return parts.join('\n\n');
}

function parseJsonl(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/).filter(Boolean);
  const turns = [];
  for (const line of lines) {
    try {
      const row = JSON.parse(line);
      const role = row.role;
      const raw = contentBlocksToText(row.message?.content);
      if (!raw && role !== 'user') continue;

      if (role === 'user') {
        const query = extractUserQuery(raw) ?? stripCursorNoise(raw);
        if (!query || query.length < 2) continue;
        turns.push({ role: 'user', text: query });
      } else if (role === 'assistant') {
        const cleaned = raw.replace(/\[REDACTED\]/g, '').trim();
        if (!cleaned) continue;
        const isMostlyTools = (cleaned.match(/>\s*\*\*Tool:\*\*/g) || []).length > 2 && cleaned.length < 500;
        if (isMostlyTools) continue;
        turns.push({ role: 'assistant', text: cleaned });
      }
    } catch {
      /* skip malformed line */
    }
  }
  return turns;
}

function turnsToMarkdown(sessionId, turns, sourcePath) {
  const lines = [
    `# Cursor 会話ログ: ${sessionId}`,
    '',
    `- **エクスポート日時:** ${new Date().toISOString()}`,
    `- **元データ:** \`${sourcePath}\``,
    `- **用途:** 別の AI がプロジェクト文脈を読み込むための記録`,
    '',
    '---',
    '',
  ];

  let msgIndex = 0;
  for (const turn of turns) {
    if (turn.role === 'user') {
      msgIndex += 1;
      lines.push(`## ユーザー (${msgIndex})`, '', turn.text, '', '---', '');
    } else {
      lines.push(`## アシスタント (${msgIndex})`, '', turn.text, '', '---', '');
    }
  }
  return lines.join('\n');
}

function findJsonlFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...findJsonlFiles(full));
    else if (entry.name.endsWith('.jsonl')) results.push(full);
  }
  return results;
}

function main() {
  fs.mkdirSync(outDir, { recursive: true });

  const jsonlFiles = findJsonlFiles(transcriptsDir);
  const indexEntries = [];

  if (jsonlFiles.length === 0) {
    console.warn('No transcript files found at:', transcriptsDir);
  }

  for (const jsonlPath of jsonlFiles) {
    const sessionId = path.basename(jsonlPath, '.jsonl');
    const turns = parseJsonl(jsonlPath);
    if (turns.length === 0) continue;

    const md = turnsToMarkdown(sessionId, turns, jsonlPath);
    const outFile = path.join(outDir, `${sessionId}.md`);
    fs.writeFileSync(outFile, md, 'utf8');

    const userCount = turns.filter((t) => t.role === 'user').length;
    indexEntries.push({ sessionId, outFile, userCount, turns: turns.length });
    console.log(`Wrote ${outFile} (${userCount} user messages)`);
  }

  // Current session supplement (this request may not be in jsonl yet)
  const currentSessionPath = path.join(outDir, '_current-session-supplement.md');
  const supplement = [
    '# 補足: 最新リクエスト（エクスポート時点）',
    '',
    `- **記録日時:** ${new Date().toISOString()}`,
    '',
    '## ユーザー',
    '',
    'この環境での会話内容を別のAIが読み込めるようにmd形式で記録してディレクトリに保存しておいてください',
    '',
    '---',
    '',
    '※ 完全なログは上記のセッション別 `.md` および `README.md` のインデックスを参照してください。',
    '',
  ].join('\n');
  fs.writeFileSync(currentSessionPath, supplement, 'utf8');

  const indexMd = [
    '# AI 向け会話ログ（Cursor）',
    '',
    'このディレクトリは **3d-browser** プロジェクトで Cursor 上で行った会話を、',
    '別の AI（ChatGPT、Claude、ローカル LLM など）が読み込みやすい Markdown に変換したものです。',
    '',
    '## 使い方',
    '',
    '1. まず [プロジェクト README](../../README.md) でアプリの目的を把握する',
    '2. 下のセッション一覧から、関連しそうな `.md` を開く',
    '3. 長いセッションはユーザー見出し（`## ユーザー`）で目的を追う',
    '',
    '## セッション一覧',
    '',
    '| セッション ID | ファイル | ユーザー発言数 |',
    '|---------------|----------|----------------|',
    ...indexEntries.map(
      (e) =>
        `| \`${e.sessionId.slice(0, 8)}…\` | [${path.basename(e.outFile)}](./${path.basename(e.outFile)}) | ${e.userCount} |`
    ),
    '',
    '| （補足） | [_current-session-supplement.md](./_current-session-supplement.md) | 最新リクエスト |',
    '',
    '## 再エクスポート',
    '',
    '```powershell',
    'node scripts/export-cursor-transcripts.mjs',
    '```',
    '',
    `**最終エクスポート:** ${new Date().toISOString()}`,
    '',
  ].join('\n');

  fs.writeFileSync(path.join(outDir, 'README.md'), indexMd, 'utf8');
  console.log('Done. Output:', outDir);
}

main();
