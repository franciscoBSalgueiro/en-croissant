import {
  ActionIcon,
  Alert,
  Button,
  CopyButton,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconAlertTriangle,
  IconCheck,
  IconCopy,
  IconRobot,
  IconSend,
  IconTrash,
} from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useAtom, useAtomValue } from "jotai";
import { memo, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import useSWRImmutable from "swr/immutable";
import { useStore } from "zustand";
import { commands } from "@/bindings";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  activeTabAtom,
  aiBaseUrlAtom,
  aiModelAtom,
  aiProviderAtom,
  aiTokenAtom,
  currentAiChatHistoryAtom,
  currentAiSummaryAtom,
  enginesAtom,
} from "@/state/atoms";
import { type AiApiMessage, buildAnalysisPrompt, buildChatSystemPrompt } from "@/utils/ai";
import { type ChatFactMove, type ChatFacts, collectChatFacts } from "@/utils/aiFacts";
import { questionMoveFens } from "@/utils/aiMoves";
import { getOpening, getLastMainlinePosition } from "@/utils/chess";
import { aiRehypePlugins } from "@/utils/markdown";
import { getNodeAtPath } from "@/utils/treeReducer";
import { unwrap } from "@/utils/unwrap";
import classes from "./AIPanel.module.css";

function AIPanel() {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const activeTab = useAtomValue(activeTabAtom);

  const store = useContext(TreeStateContext)!;
  const root = useStore(store, (s) => s.root);
  const headers = useStore(store, (s) => s.headers);
  const position = useStore(store, (s) => s.position);
  const currentFen = useStore(store, (s) => s.currentNode().fen);

  const [provider] = useAtom(aiProviderAtom);
  const [baseUrl] = useAtom(aiBaseUrlAtom);
  const [model] = useAtom(aiModelAtom);
  const [token] = useAtom(aiTokenAtom);
  const engines = useAtomValue(enginesAtom);

  const [summary, setSummary] = useAtom(currentAiSummaryAtom);
  const [chatHistory, setChatHistory] = useAtom(currentAiChatHistoryAtom);

  const [input, setInput] = useState("");
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);

  const chatEndRef = useRef<HTMLDivElement>(null);

  const { data: opening = "" } = useSWRImmutable(
    ["ai-opening", activeTab, root.fen, ...getLastMainlinePosition(root)],
    () => getOpening(root, getLastMainlinePosition(root)),
    { keepPreviousData: true },
  );

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [chatHistory, chatLoading]);

  const generateSummary = useCallback(async () => {
    if (summaryLoading) return;
    setSummaryLoading(true);
    try {
      const messages: AiApiMessage[] = [
        { role: "user", content: buildAnalysisPrompt(root, headers, opening) },
      ];
      const res = await commands.aiChat(provider, baseUrl, model, messages, token || null, null);
      setSummary(unwrap(res));
    } catch {
      // unwrap already showed a notification
    } finally {
      setSummaryLoading(false);
    }
  }, [provider, baseUrl, model, token, root, headers, opening, summaryLoading, setSummary]);

  const sendChat = useCallback(async () => {
    const question = input.trim();
    if (!question || chatLoading) return;

    setInput("");
    const previousHistory = chatHistory;
    const newHistory = [...previousHistory, { role: "user" as const, content: question }];
    setChatHistory(newHistory);
    setChatLoading(true);
    try {
      // When the question names moves ("why was 16...e4 bad?"), give the model
      // the exact positions around them plus pre-computed engine verdicts: it
      // cannot be trusted to replay the game or to judge a raw FEN itself.
      const moveFacts: ChatFactMove[] = questionMoveFens(root, question).map((f) => ({
        ref: f.ref,
        san: f.san,
        beforeFen: f.beforeFen,
        afterFen: f.afterFen,
        beforeScore: getNodeAtPath(root, f.path.slice(0, -1)).score?.value ?? null,
        afterScore: getNodeAtPath(root, f.path).score?.value ?? null,
      }));
      let facts: ChatFacts | null = null;
      try {
        facts = await collectChatFacts(
          engines,
          activeTab ?? "",
          currentFen,
          getNodeAtPath(root, position).score?.value ?? null,
          moveFacts,
        );
      } catch {
        // Without engine facts the prompt still carries the FENs and the
        // decoded boards
        facts = null;
      }
      const system = buildChatSystemPrompt(root, headers, position, currentFen, opening, facts);
      const messages: AiApiMessage[] = [{ role: "system", content: system }, ...newHistory];
      const res = await commands.aiChat(provider, baseUrl, model, messages, token || null, null);
      const answer = unwrap(res);
      setChatHistory((prev) => [...prev, { role: "assistant", content: answer }]);
    } catch {
      // The failed question doesn't stay in the thread, so it doesn't
      // poison the conversation
      setChatHistory(previousHistory);
    } finally {
      setChatLoading(false);
    }
  }, [
    input,
    chatLoading,
    chatHistory,
    provider,
    baseUrl,
    model,
    token,
    engines,
    activeTab,
    root,
    headers,
    position,
    currentFen,
    opening,
    setChatHistory,
  ]);

  // The token is optional for local servers (Ollama, LM Studio, ...), but the
  // Anthropic API always needs a key (its URL may be blank: the official API)
  // and the Claude subscription (Claude Code CLI) needs nothing at all
  const configured =
    provider === "claude-code"
      ? true
      : provider === "anthropic"
        ? model.trim() !== "" && token.trim() !== ""
        : baseUrl.trim() !== "" && model.trim() !== "";

  return (
    <div className={classes.root}>
      <Stack gap="xs" px="xs" pt="xs" pb="xs">
        <Group gap="xs" wrap="nowrap">
          <Button
            autoContrast
            size="xs"
            flex={1}
            leftSection={<IconRobot size="0.875rem" />}
            loading={summaryLoading}
            disabled={root.children.length === 0 || !configured}
            onClick={generateSummary}
          >
            {summary
              ? t("Board.Analysis.AIPanel.RegenerateSummary")
              : t("Board.Analysis.AIPanel.GenerateSummary")}
          </Button>
          {chatHistory.length > 0 && (
            <Tooltip label={t("Board.Analysis.AIPanel.ClearChat")}>
              <ActionIcon variant="default" size="lg" onClick={() => setChatHistory([])}>
                <IconTrash size="0.875rem" />
              </ActionIcon>
            </Tooltip>
          )}
        </Group>
        {!configured && (
          <Alert
            color="yellow"
            variant="light"
            icon={<IconAlertTriangle size="0.875rem" />}
            fz="xs"
          >
            {t("Board.Analysis.AIPanel.ConfigureFirst")}
            <Button size="xs" variant="light" mt="xs" onClick={() => navigate({ to: "/settings" })}>
              {t("Board.Analysis.AIPanel.OpenSettings")}
            </Button>
          </Alert>
        )}
      </Stack>

      <div style={{ flex: 1, overflow: "hidden" }}>
        <ScrollArea offsetScrollbars style={{ height: "100%" }}>
          <Stack gap="sm" p="xs">
            {summary && (
              <Paper withBorder p="sm" className={`${classes.summary} ${classes.copyable}`}>
                <CopyAiButton content={summary} />
                <AiMarkdown content={summary} />
              </Paper>
            )}
            <Stack gap="xs">
              {chatHistory.map((message, i) => (
                <ChatBubble key={i} role={message.role} content={message.content} />
              ))}
              {chatLoading && (
                <Group gap="xs" wrap="nowrap">
                  <Text fz="sm" c="dimmed">
                    {t("Board.Analysis.AIPanel.Thinking")}
                  </Text>
                </Group>
              )}
              <div ref={chatEndRef} />
            </Stack>
          </Stack>
        </ScrollArea>
      </div>

      <Group gap="xs" wrap="nowrap" px="xs" py="xs">
        <TextInput
          flex={1}
          size="xs"
          placeholder={t("Board.Analysis.AIPanel.ChatPlaceholder")}
          value={input}
          disabled={chatLoading || !configured}
          onChange={(e) => setInput(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void sendChat();
            }
          }}
        />
        <ActionIcon
          variant="default"
          size="lg"
          disabled={input.trim() === "" || chatLoading || !configured}
          onClick={sendChat}
        >
          <IconSend size="0.875rem" />
        </ActionIcon>
      </Group>
    </div>
  );
}

// Markdown for AI answers. Move references ("22.Nb5", "5...Qf6") are plain
// text: they are not linked to the board.
function AiMarkdown({ content }: { content: string }) {
  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={aiRehypePlugins}
      components={{
        a: ({ node: _node, href, children, ...props }) => (
          <a {...props} href={href} target="_blank" rel="noreferrer">
            {children}
          </a>
        ),
      }}
    >
      {content}
    </Markdown>
  );
}

// Copies the raw Markdown of an AI answer to the clipboard
function CopyAiButton({ content }: { content: string }) {
  const { t } = useTranslation();
  return (
    <CopyButton value={content} timeout={2000}>
      {({ copied, copy }) => (
        <Tooltip label={copied ? t("Common.Copied") : t("Menu.Edit.Copy")} withArrow>
          <ActionIcon
            className={classes.copyButton}
            size="sm"
            variant="subtle"
            color={copied ? "teal" : "gray"}
            onClick={copy}
            aria-label={copied ? t("Common.Copied") : t("Menu.Edit.Copy")}
          >
            {copied ? <IconCheck size="0.875rem" /> : <IconCopy size="0.875rem" />}
          </ActionIcon>
        </Tooltip>
      )}
    </CopyButton>
  );
}

function ChatBubble({ role, content }: { role: "user" | "assistant"; content: string }) {
  return (
    <Group wrap="nowrap" justify={role === "user" ? "flex-end" : "flex-start"}>
      <div
        className={role === "user" ? classes.user : `${classes.assistant} ${classes.copyable}`}
        style={{ maxWidth: "95%" }}
      >
        {role === "assistant" ? (
          <>
            <CopyAiButton content={content} />
            <AiMarkdown content={content} />
          </>
        ) : (
          <span style={{ whiteSpace: "pre-wrap" }}>{content}</span>
        )}
      </div>
    </Group>
  );
}

export default memo(AIPanel);
