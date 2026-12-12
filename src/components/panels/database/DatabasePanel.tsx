import { Alert, Group, ScrollArea, Select, Stack, Tabs, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconCheck, IconCloud, IconDatabase } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { memo, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import useSWR from "swr/immutable";
import { match } from "ts-pattern";
import { useStore } from "zustand";
import { TreeStateContext } from "@/components/common/TreeStateContext";
import {
  currentDbTabAtom,
  currentDbTypeAtom,
  currentLocalOptionsAtom,
  currentTabAtom,
  lichessOptionsAtom,
  masterOptionsAtom,
  referenceDbAtom,
  sessionsAtom,
  storedReferenceDbAtom,
} from "@/state/atoms";
import { getDatabases, type Opening, query_games, searchPosition } from "@/utils/db";
import { formatNumber } from "@/utils/format";
import { convertToNormalized, getLichessGames, getMasterGames } from "@/utils/lichess/api";
import type { LichessGamesOptions, MasterGamesOptions } from "@/utils/lichess/explorer";
import type { GameQuery } from "@/bindings";
import DatabaseLoader from "./DatabaseLoader";
import GamesTable from "./GamesTable";
import NoDatabaseWarning from "./NoDatabaseWarning";
import OpeningsTable from "./OpeningsTable";
import LichessOptionsPanel from "./options/LichessOptionsPanel";
import LocalOptionsPanel from "./options/LocalOptionsPanel";
import MasterOptionsPanel from "./options/MastersOptionsPanel";

type DBType =
  | { type: "local"; options: LocalOptions }
  | {
      type: "lch_all";
      options: LichessGamesOptions;
      fen: string;
      token: string;
    }
  | {
      type: "lch_master";
      options: MasterGamesOptions;
      fen: string;
      token: string;
    };

export type LocalOptions = Omit<GameQuery, "options"> & {
  path: string | null;
};

function sortOpenings(openings: Opening[]) {
  return openings.sort((a, b) => b.total - a.total);
}

async function fetchOpening(db: DBType, tab: string) {
  return match(db)
    .with({ type: "lch_all" }, async ({ fen, options, token }) => {
      const data = await getLichessGames(fen, options, token);
      return {
        openings: data.moves.map((move) => ({
          move: move.san,
          total: move.white + move.black + move.draws,
          white: move.white,
          black: move.black,
          draw: move.draws,
        })),
        games: await convertToNormalized(data.topGames || data.recentGames || []),
      };
    })
    .with({ type: "lch_master" }, async ({ fen, options, token }) => {
      const data = await getMasterGames(fen, options, token);
      return {
        openings: data.moves.map((move) => ({
          move: move.san,
          total: move.white + move.black + move.draws,
          white: move.white,
          black: move.black,
          draw: move.draws,
        })),
        games: await convertToNormalized(data.topGames || data.recentGames || []),
      };
    })
    .with({ type: "local" }, async ({ options }) => {
      if (!options.path) throw Error("Missing reference database");
      const positionData = await searchPosition(options, tab);
      return {
        openings: sortOpenings(positionData[0]),
        games: positionData[1],
      };
    })
    .exhaustive();
}

function DatabasePanel() {
  const { t } = useTranslation();

  const store = useContext(TreeStateContext)!;
  const fen = useStore(store, (s) => s.currentNode().fen);
  const referenceDatabase = useAtomValue(referenceDbAtom);
  const setReferenceDatabase = useSetAtom(storedReferenceDbAtom);
  const sessions = useAtomValue(sessionsAtom);
  const [debouncedFen] = useDebouncedValue(fen, 50);
  const [lichessOptions, setLichessOptions] = useAtom(lichessOptionsAtom);
  const [masterOptions, setMasterOptions] = useAtom(masterOptionsAtom);
  const [localFilters, setLocalOptions] = useAtom(currentLocalOptionsAtom);
  const localOptions: LocalOptions = { ...localFilters, path: referenceDatabase };
  const [db, setDb] = useAtom(currentDbTypeAtom);
  const explorerToken = sessions.find((session) => session.lichess?.accessToken)?.lichess
    ?.accessToken;
  const missingExplorerToken = db !== "local" && !explorerToken;

  const { data: databases } = useSWR("databases", () => getDatabases());

  const localDbItems = (databases ?? [])
    .filter((d) => d.type === "success")
    .map((d) => ({ value: `local:${d.file}`, label: d.title || d.filename }));

  const dbSelectData = [
    ...(localDbItems.length > 0 ? [{ group: t("Board.Database.Local"), items: localDbItems }] : []),
    {
      group: t("Import.Online"),
      items: [
        { value: "lch_all", label: t("Board.Database.LichessAll") },
        { value: "lch_master", label: t("Board.Database.LichessMaster") },
      ],
    },
  ];

  const selectedDbValue =
    db === "local" ? (referenceDatabase ? `local:${referenceDatabase}` : null) : db;

  const handleDbChange = (value: string | null) => {
    if (!value) return;
    if (value === "lch_all" || value === "lch_master") {
      setDb(value);
    } else if (value.startsWith("local:")) {
      setDb("local");
      setReferenceDatabase(value.slice("local:".length));
    }
  };

  useEffect(() => {
    if (db === "local") {
      setLocalOptions((q) => ({
        ...q,
        position: { fen: debouncedFen, type_: "exact" },
      }));
    }
  }, [debouncedFen, setLocalOptions, setMasterOptions, setLichessOptions, db]);

  const dbType: DBType = match(db)
    .with("local", (v) => ({
      type: v,
      options: localOptions,
    }))
    .with("lch_all", (v) => ({
      type: v,
      options: lichessOptions,
      fen: debouncedFen,
      token: explorerToken ?? "",
    }))
    .with("lch_master", (v) => ({
      type: v,
      options: masterOptions,
      fen: debouncedFen,
      token: explorerToken ?? "",
    }))
    .exhaustive();

  const tab = useAtomValue(currentTabAtom);
  const [tabType, setTabType] = useAtom(currentDbTabAtom);
  const [gamesPagination, setGamesPagination] = useState({ key: "", page: 1 });
  const localGamesKey = JSON.stringify(localOptions);
  const gamesPage = gamesPagination.key === localGamesKey ? gamesPagination.page : 1;
  const {
    data: localGames,
    isLoading: gamesLoading,
    error: gamesError,
  } = useSWR(
    db === "local" && tabType === "games" && localOptions.path && localOptions.position?.fen
      ? (["position-games", localOptions, gamesPage] as const)
      : null,
    ([, options, page]) =>
      query_games(options.path!, {
        ...options,
        sides: options.sides ?? "WhiteBlack",
        options: { page, pageSize: 20, skipCount: false, sort: "averageElo", direction: "desc" },
      }),
  );

  const {
    data: openingData,
    isLoading,
    error,
  } = useSWR(
    tabType !== "options" &&
      (db !== "local" || tabType === "stats") &&
      !missingExplorerToken &&
      (dbType.type !== "local" || Boolean(dbType.options.path && dbType.options.position?.fen))
      ? dbType
      : null,
    async (dbType: DBType) => {
      return fetchOpening(dbType, tab?.value || "");
    },
  );

  const grandTotal = openingData?.openings?.reduce((acc, curr) => acc + curr.total, 0);

  const header = (
    <>
      <Group justify="space-between" w="100%" wrap="nowrap" gap="sm">
        <Select
          data={dbSelectData}
          value={selectedDbValue}
          onChange={handleDbChange}
          placeholder={t("Board.Database.SelectReference")}
          leftSection={db === "local" ? <IconDatabase size="1rem" /> : <IconCloud size="1rem" />}
          renderOption={({ option, checked }) => (
            <Group gap="xs" wrap="nowrap" flex={1} miw={0}>
              {option.value.startsWith("local:") ? (
                <IconDatabase size="1rem" style={{ flexShrink: 0 }} />
              ) : (
                <IconCloud size="1rem" style={{ flexShrink: 0 }} />
              )}
              <Text size="sm" truncate flex={1}>
                {option.label}
              </Text>
              {checked && <IconCheck size="1rem" style={{ flexShrink: 0, opacity: 0.6 }} />}
            </Group>
          )}
          size="sm"
          flex={1}
          maw={tabType === "options" ? undefined : 300}
          allowDeselect={false}
        />

        {tabType !== "options" && (
          <Text style={{ whiteSpace: "nowrap" }}>
            {t("Board.Database.Matches", {
              matches: formatNumber(
                db === "local" && tabType === "games"
                  ? (localGames?.count ?? 0)
                  : Math.max(grandTotal || 0, openingData?.games.length || 0),
              ),
            })}
          </Text>
        )}
      </Group>
      <DatabaseLoader isLoading={isLoading || gamesLoading} tab={tab?.value ?? null} />
    </>
  );

  return (
    <Stack h="100%" gap={0}>
      <Tabs
        defaultValue="stats"
        orientation="vertical"
        placement="right"
        value={tabType}
        onChange={(v) => setTabType(v!)}
        display="flex"
        flex={1}
        style={{ overflow: "hidden" }}
      >
        <Tabs.List>
          <Tabs.Tab value="stats">{t("Board.Database.Stats")}</Tabs.Tab>
          <Tabs.Tab value="games">{t("Board.Database.Games")}</Tabs.Tab>
          <Tabs.Tab value="options">{t("Board.Database.Options")}</Tabs.Tab>
        </Tabs.List>

        <PanelWithError
          value="stats"
          error={error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          <OpeningsTable openings={openingData?.openings || []} loading={isLoading} fen={fen} />
        </PanelWithError>
        <PanelWithError
          value="games"
          error={db === "local" ? gamesError : error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          <GamesTable
            games={db === "local" ? localGames?.data || [] : openingData?.games || []}
            loading={db === "local" ? gamesLoading : isLoading}
            databasePath={dbType.type === "local" ? dbType.options.path : null}
            pagination={
              db === "local"
                ? {
                    page: gamesPage,
                    totalRecords: localGames?.count ?? 0,
                    onPageChange: (page) => setGamesPagination({ key: localGamesKey, page }),
                  }
                : undefined
            }
          />
        </PanelWithError>
        <PanelWithError
          value="options"
          error={error}
          type={db}
          header={header}
          missingExplorerToken={missingExplorerToken}
        >
          <ScrollArea flex={1} offsetScrollbars pt="sm">
            {match(db)
              .with(
                "local",
                () => referenceDatabase && <LocalOptionsPanel file={referenceDatabase} />,
              )
              .with("lch_all", () => <LichessOptionsPanel />)
              .with("lch_master", () => <MasterOptionsPanel />)
              .exhaustive()}
          </ScrollArea>
        </PanelWithError>
      </Tabs>
    </Stack>
  );
}

function PanelWithError(props: {
  value: string;
  error: string;
  type: string;
  header: React.ReactNode;
  children: React.ReactNode;
  missingExplorerToken: boolean;
}) {
  const referenceDatabase = useAtomValue(referenceDbAtom);
  const { t } = useTranslation();
  let children = props.children;
  if (props.type === "local" && !referenceDatabase) {
    children = <NoDatabaseWarning />;
  }
  if (props.missingExplorerToken && props.type !== "local") {
    children = (
      <Alert color="yellow">
        {t("Board.Database.ExplorerAuthRequired1")} <Link to="/accounts">{t("SideBar.User")}</Link>{" "}
        {t("Board.Database.ExplorerAuthRequired2")}
      </Alert>
    );
  }
  if (props.error) {
    children = <Alert color="red">{props.error.toString()}</Alert>;
  }

  return (
    <Tabs.Panel
      py="xs"
      px="sm"
      value={props.value}
      flex={1}
      style={{ display: "flex", flexDirection: "column", overflow: "hidden" }}
    >
      {props.header}
      {children}
    </Tabs.Panel>
  );
}

export default memo(DatabasePanel);
