"use client";

// The buttons in the top right corner of the home page and the online lobby.
// Phones have no room for six of them: the mailbox, quests and profile stay,
// the others move into the ☰ menu.

import Link from "next/link";
import { DonateLink } from "@/components/Donate";
import { HeaderMenu } from "@/components/HeaderMenu";
import { Mailbox } from "@/components/Mailbox";
import { QuestsLink } from "@/components/Quests";
import { CollectionLink } from "@/components/RoleCollection";
import { SfxToggle } from "@/components/Sfx";
import { useT } from "@/lib/i18n";

export function TopBar() {
  const t = useT();
  return (
    <div className="fixed top-3 right-[calc(0.75rem+var(--sar))] z-50 flex gap-2">
      <span className="hidden sm:contents">
        <SfxToggle />
      </span>
      <Mailbox />
      <QuestsLink />
      <span className="hidden sm:contents">
        <CollectionLink />
        <DonateLink />
      </span>
      <Link href="/profile" className="btn-ghost btn-sm" title={t("profile.open")}>
        👤 <span className="sr-only">{t("profile.open")}</span>
      </Link>
      <HeaderMenu className="sm:hidden">
        <SfxToggle />
        <CollectionLink />
        <DonateLink />
      </HeaderMenu>
    </div>
  );
}
