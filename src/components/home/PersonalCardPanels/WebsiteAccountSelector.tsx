import { Group, Select } from "@mantine/core";
import { useAtomValue } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { sessionsAtom } from "@/state/atoms";

interface WebsiteAccountSelectorProps {
  playerName: string;
  onWebsiteChange: (website: string | null) => void;
  onAccountChange: (account: string | null) => void;
  allowAll: boolean;
}

const WebsiteAccountSelector = ({
  playerName,
  onWebsiteChange,
  onAccountChange,
  allowAll,
}: WebsiteAccountSelectorProps) => {
  const sessions = useAtomValue(sessionsAtom);
  const { t } = useTranslation();

  const websites = [];
  if (sessions.some((s) => s.player === playerName && s.chessCom?.username)) {
    websites.push({ value: "Chess.com", label: "Chess.com" });
  }
  if (sessions.some((s) => s.player === playerName && s.lichess?.username)) {
    websites.push({ value: "Lichess", label: "Lichess" });
  }

  if (allowAll) {
    websites.unshift({ value: "All websites", label: t("Home.Personal.AllWebsites") });
  }

  const [website, setWebsite] = useState<string | null>(websites[0]?.value);
  const [account, setAccount] = useState<string | null>("All accounts");

  useEffect(() => {
    onWebsiteChange(website);
  }, [website, onWebsiteChange]);

  useEffect(() => {
    onAccountChange(account);
  }, [account, onAccountChange]);

  const accounts = ["All accounts"].concat(
    sessions
      .filter(
        (s) =>
          s.player === playerName &&
          ((website === "Chess.com" && s.chessCom?.username) ||
            (website === "Lichess" && s.lichess?.username)),
      )
      .map((s) => s.chessCom?.username || s.lichess?.username)
      .filter((username): username is string => username !== undefined && username !== null),
  );

  return (
    <Group grow>
      <Select
        pt="lg"
        label={t("Home.Personal.Website")}
        value={website}
        onChange={(value) => {
          setWebsite(value);
          setAccount("All accounts");
        }}
        data={websites}
        allowDeselect={false}
      />
      {website !== "All websites" && accounts.filter((a) => a !== "All accounts").length > 1 && (
        <Select
          pt="lg"
          label={t("Home.Personal.Account")}
          value={account}
          onChange={(value) => setAccount(value)}
          data={accounts.map((name) => ({
            value: name,
            label: name === "All accounts" ? t("Home.Personal.AllAccounts") : name,
          }))}
          allowDeselect={false}
        />
      )}
    </Group>
  );
};

export default WebsiteAccountSelector;
