import {
  ArrowRight,
  Check,
  Coins,
  EyeOff,
  LockKeyhole,
  PartyPopper,
  Sparkles,
  Trophy,
} from "lucide-react";
import Image from "next/image";
import { useTranslations } from "next-intl";

import { BlockchainAvatar } from "@/components/match/BlockchainAvatar";
import { HandImage } from "@/components/match/HandImage";
import { Link } from "@/i18n/navigation";
import type { Move } from "@/lib/moves";
import { cn } from "@/lib/utils";

/** Rules with the hand images, how a round works, and the Zama encryption behind it. */
export function HowItWorks() {
  const t = useTranslations("Landing.how");
  const tMoves = useTranslations("Moves");

  // each hand and the one it beats: rock > scissors, paper > rock, scissors > paper
  const rules: { move: Move; beats: Move; key: "rock" | "paper" | "scissors" }[] = [
    { move: 0, beats: 2, key: "rock" },
    { move: 1, beats: 0, key: "paper" },
    { move: 2, beats: 1, key: "scissors" },
  ];
  const names = { 0: tMoves("rock"), 1: tMoves("paper"), 2: tMoves("scissors") } as const;

  const steps = [
    { icon: <LockKeyhole />, key: "pick" },
    { icon: <EyeOff />, key: "hidden" },
    { icon: <Sparkles />, key: "reveal" },
  ] as const;

  return (
    <div className="mt-10 flex w-full max-w-4xl flex-col gap-10">
      <Divider />
      {/* the rules (target of the hero's first scroll, see HeroScrollSnap) */}
      <div id="rules" className={cn(SECTION, "scroll-mt-24")}>
        <h2 className="text-2xl font-bold tracking-tight text-gray-700 sm:text-3xl dark:text-gray-300">
          {t("rulesTitle")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {rules.map((r) => (
            <div key={r.key} className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <HandImage move={r.move} alt={names[r.move]} className="w-20" sizes="80px" />
                <span className="text-xs font-bold text-amber-600 uppercase dark:text-amber-400">{t("beats")}</span>
                <HandImage
                  move={r.beats}
                  alt={names[r.beats]}
                  flip
                  className="w-14 opacity-50 grayscale"
                  sizes="56px"
                />
              </div>
              <p className="font-semibold">{t(`rules.${r.key}`)}</p>
            </div>
          ))}
        </div>
        {/* the two extra rules: draws and the match goal */}
        <div className="grid gap-3 text-left sm:grid-cols-2">
          <NoteTile
            art={
              <span className="flex items-center gap-1">
                <HandImage move={0} alt="" className="w-9 rounded-lg" sizes="36px" />
                <span className="text-sm font-bold text-muted-foreground">=</span>
                <HandImage move={0} alt="" flip className="w-9 rounded-lg" sizes="36px" />
              </span>
            }
            title={t("drawTitle")}
            body={t("drawBody")}
          />
          <NoteTile
            art={
              <span className="flex size-9 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400">
                <Trophy className="size-5" />
              </span>
            }
            title={t("goalTitle")}
            body={t("goalBody")}
          />
        </div>
      </div>

      <Divider />
      {/* a round, step by step */}
      <div className={SECTION}>
        <h2 className="text-2xl font-bold tracking-tight text-gray-700 sm:text-3xl dark:text-gray-300">
          {t("stepsTitle")}
        </h2>
        <ol className="grid gap-4 text-left sm:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s.key} className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-full bg-brand text-sm font-bold text-brand-foreground">
                  {i + 1}
                </span>
                <span className="text-brand [&_svg]:size-5" aria-hidden>
                  {s.icon}
                </span>
              </div>
              <h3 className="text-lg font-semibold">{t(`steps.${s.key}.title`)}</h3>
              <p className="text-base text-muted-foreground">{t(`steps.${s.key}.body`)}</p>
            </li>
          ))}
        </ol>
      </div>

      <Divider />
      {/* the two ways to play */}
      <div className={SECTION}>
        <h2 className="text-2xl font-bold tracking-tight text-gray-700 sm:text-3xl dark:text-gray-300">
          {t("modesTitle")}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <ModeCard
            href={{ pathname: "/create", query: { opponent: "friend" } }}
            art={
              <>
                <HandImage move={0} alt="" className="w-16" sizes="64px" />
                <span className="text-sm font-black text-brand italic">VS</span>
                <HandImage move={1} alt="" flip className="w-16" sizes="64px" />
              </>
            }
            title={t("modes.friend.title")}
            body={t("modes.friend.body")}
            cta={t("modes.friend.cta")}
          />
          <ModeCard
            href={{ pathname: "/create", query: { opponent: "blockchain" } }}
            art={
              <>
                <HandImage move={2} alt="" className="w-16" sizes="64px" />
                <span className="text-sm font-black text-brand italic">VS</span>
                <BlockchainAvatar className="size-16 rounded-2xl" />
              </>
            }
            title={t("modes.solo.title")}
            body={t("modes.solo.body")}
            cta={t("modes.solo.cta")}
          />
        </div>
      </div>

      <Divider />
      {/* the two match modes */}
      <div className={SECTION}>
        <h2 className="text-2xl font-bold tracking-tight text-gray-700 sm:text-3xl dark:text-gray-300">
          {t("gameModesTitle")}
        </h2>
        <div className="grid gap-4 text-left sm:grid-cols-2">
          <GameModeCard
            icon={<PartyPopper />}
            iconClass="bg-brand/10 text-brand"
            title={t("gameModes.enjoy.title")}
            tag={t("gameModes.enjoy.tag")}
            points={[t("gameModes.enjoy.p1"), t("gameModes.enjoy.p2")]}
          />
          <GameModeCard
            icon={<Coins />}
            iconClass="bg-amber-500/15 text-amber-600 dark:text-amber-400"
            title={t("gameModes.friction.title")}
            tag={t("gameModes.friction.tag")}
            points={[
              t("gameModes.friction.p1"),
              t("gameModes.friction.p2"),
              t("gameModes.friction.p3"),
              t("gameModes.friction.p4"),
            ]}
          />
        </div>
      </div>

      <Divider />
      {/* the encryption behind it */}
      <div className="flex flex-col items-center gap-3 rounded-2xl border border-brand/30 bg-brand/5 p-6 sm:flex-row sm:items-start sm:text-left">
        <Image src="/images/logo/Purple_D.png" alt="" width={48} height={48} className="size-12 shrink-0" />
        <div className="flex flex-col gap-1.5">
          <h3 className="text-lg font-bold">{t("zamaTitle")}</h3>
          <p className="text-base text-muted-foreground">
            {t.rich("zamaBody", {
              zama: (chunks) => (
                <a
                  href="https://www.zama.org/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground underline underline-offset-4 hover:text-brand"
                >
                  {chunks}
                </a>
              ),
            })}
          </p>
        </div>
      </div>
    </div>
  );
}

function ModeCard({
  href,
  art,
  title,
  body,
  cta,
}: {
  href: React.ComponentProps<typeof Link>["href"];
  art: React.ReactNode;
  title: string;
  body: string;
  cta: string;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col items-center gap-4 rounded-2xl border bg-card p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <span className="flex items-center gap-3" aria-hidden>
        {art}
      </span>
      <span className="text-xl font-bold">{title}</span>
      <span className="text-base text-muted-foreground">{body}</span>
      <span className="mt-auto inline-flex items-center gap-1.5 font-semibold text-brand">
        {cta}
        <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

function GameModeCard({
  icon,
  iconClass,
  title,
  tag,
  points,
}: {
  icon: React.ReactNode;
  iconClass: string;
  title: string;
  tag: string;
  points: string[];
}) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`flex size-12 shrink-0 items-center justify-center rounded-2xl [&_svg]:size-6 ${iconClass}`}>
          {icon}
        </span>
        <div className="flex flex-col">
          <span className="text-xl font-bold">{title}</span>
          <span className="text-sm text-muted-foreground">{tag}</span>
        </div>
      </div>
      <ul className="flex flex-col gap-2">
        {points.map((p) => (
          <li key={p} className="flex gap-2 text-base text-muted-foreground">
            <Check className="mt-1 size-4 shrink-0 text-brand" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function NoteTile({ art, title, body }: { art: React.ReactNode; title: string; body: string }) {
  return (
    <div className="flex items-center gap-4 rounded-xl border border-dashed bg-muted/40 px-4 py-3">
      <span className="shrink-0" aria-hidden>
        {art}
      </span>
      <div className="flex flex-col">
        <span className="font-semibold">{title}</span>
        <span className="text-sm text-muted-foreground">{body}</span>
      </div>
    </div>
  );
}

/** A "How it works" section: a light panel so each part stands apart (its cards stay white on it). */
const SECTION = "flex flex-col gap-5 rounded-3xl bg-muted/60 p-5 sm:p-8";

/** Section break: a line fading out at both ends, with the brand "D" fist mark in the middle. */
function Divider() {
  // extra room above the line only: the section before it ends further up, the next one starts close under it
  return (
    <div className="mt-2 flex items-center gap-3 sm:mt-6" aria-hidden>
      <span className="h-px flex-1 bg-linear-to-r from-transparent to-border" />
      <Image src="/images/logo/Purple_D.png" alt="" width={24} height={24} className="size-6 shrink-0" />
      <span className="h-px flex-1 bg-linear-to-l from-transparent to-border" />
    </div>
  );
}
