"use client";

import { Info, Minus, Plus, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { parseEventLogs, type Address } from "viem";
import { useAccount } from "wagmi";
import { simulateContract, writeContract } from "wagmi/actions";

import { rpsFactoryAbi } from "@/abi/rpsFactory";
import { TxButton } from "@/components/TxButton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { factoryContract, Mode } from "@/config/contracts";
import { wagmiConfig } from "@/config/wagmi";
import { useChainTime } from "@/hooks/useChainTime";
import { useFactoryParams } from "@/hooks/useFactoryParams";
import { useFormat } from "@/hooks/useFormat";
import { useRememberCreatedMatch } from "@/hooks/useMyMatches";
import { useTx } from "@/hooks/useTx";
import { useRouter } from "@/i18n/navigation";
import {
  deriveArgs,
  hasErrors,
  maxWinsNeeded,
  validateCreateForm,
  type CreateForm,
  type FormErrorKey,
  type Opponent,
} from "@/lib/createMatch";
import { parseEthInput } from "@/lib/format";
import {
  ACCEPT_TIMEOUT_PRESETS,
  DEFAULT_ACCEPT_TIMEOUT,
  DEFAULT_MOVE_TIMEOUT,
  fromDateTimeLocal,
  MOVE_TIMEOUT_PRESETS,
  toDateTimeLocal,
} from "@/lib/time";

import { CreateSummary } from "./CreateSummary";
import { PlayersPicker } from "./PlayersPicker";

const DEFAULT_WINS = 2;

export function CreateMatchForm({ initialOpponent }: { initialOpponent: Opponent }) {
  const t = useTranslations("Create");
  const tErr = useTranslations("Create.errors");
  const fmt = useFormat();
  const router = useRouter();
  const { address: me } = useAccount();
  const { now } = useChainTime();
  const { params: factory, isLoading, isError, refetch } = useFactoryParams();
  const { run, isPending } = useTx();
  const rememberCreatedMatch = useRememberCreatedMatch();

  // form state
  const [opponent, setOpponent] = useState<Opponent>(initialOpponent);
  const [organize, setOrganize] = useState(false);
  const [playerAInput, setPlayerAInput] = useState("");
  const [playerBInput, setPlayerBInput] = useState("");
  const [playerA, setPlayerA] = useState<Address | undefined>();
  const [playerB, setPlayerB] = useState<Address | undefined>();
  const [mode, setMode] = useState<CreateForm["mode"]>(Mode.Enjoy);
  const [seedInput, setSeedInput] = useState("");
  const [winsNeeded, setWinsNeeded] = useState(DEFAULT_WINS);
  const [moveTimeout, setMoveTimeout] = useState(DEFAULT_MOVE_TIMEOUT);
  const [acceptTimeout, setAcceptTimeout] = useState(DEFAULT_ACCEPT_TIMEOUT);
  const [startOverride, setStartOverride] = useState<number | null>(null);
  const [endOverride, setEndOverride] = useState<number | null>(null);
  const [attempted, setAttempted] = useState(false);

  const onResolvedA = useCallback((a: Address | undefined) => setPlayerA(a), []);
  const onResolvedB = useCallback((a: Address | undefined) => setPlayerB(a), []);

  const form: CreateForm = {
    opponent,
    organize,
    me,
    playerA,
    playerB,
    mode,
    seedWei: parseEthInput(seedInput),
    winsNeeded,
    moveTimeout,
    acceptTimeout,
    startOverride,
    endOverride,
  };

  const args = factory && now !== undefined ? deriveArgs(form, factory, now) : undefined;
  const errors = factory && now !== undefined ? validateCreateForm(form, factory, now) : {};
  const err = (key: FormErrorKey | undefined, show = true) => (key && show ? tErr(key) : undefined);

  if (isError) {
    return (
      <Alert variant="destructive">
        <AlertTitle>{t("loadErrorTitle")}</AlertTitle>
        <AlertDescription>{t("loadError")}</AlertDescription>
      </Alert>
    );
  }
  if (isLoading || !factory || !args || now === undefined) return <FormSkeleton />;

  const maxWins = maxWinsNeeded(factory.maxRounds);
  const solo = args.solo;

  async function submit() {
    setAttempted(true);
    // fee, pause or limits may have changed since the page loaded
    const latest = (await refetch()) ?? factory;
    if (!latest || now === undefined || !me) return;
    const fresh = deriveArgs(form, latest, now);
    if (hasErrors(validateCreateForm(form, latest, now)) || !fresh.playerA || !fresh.playerB) return;

    const result = await run(
      async () => {
        const { request } = await simulateContract(wagmiConfig, {
          ...factoryContract,
          functionName: "createMatch",
          args: [
            fresh.mode,
            fresh.playerA!,
            fresh.playerB!,
            fresh.winsNeeded,
            fresh.moveTimeout,
            fresh.acceptTimeout,
            BigInt(fresh.start),
            BigInt(fresh.end),
          ],
          value: fresh.value,
          account: me,
        });
        return writeContract(wagmiConfig, request);
      },
      { pending: "createPending", success: "createSuccess" },
    );

    if (!result.ok) {
      // a default start that went stale is recomputed from chain time on the next render
      if (result.error === "startTooEarly" && startOverride !== null) setStartOverride(null);
      return;
    }

    const [created] = parseEventLogs({
      abi: rpsFactoryAbi,
      eventName: "MatchCreated",
      logs: result.receipt.logs,
    }).filter((log) => log.address.toLowerCase() === factoryContract.address.toLowerCase());
    if (!created) return;
    const { matchAddr, creator, playerA: a, playerB: b, mode: m } = created.args;
    rememberCreatedMatch(me, {
      address: matchAddr,
      creator,
      playerA: a,
      playerB: b,
      mode: m,
      blockNumber: String(created.blockNumber),
    });
    router.push(`/match/${matchAddr}?created=1`);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {!factory.isActive && (
          <Alert variant="destructive">
            <AlertTitle>{tErr("paused")}</AlertTitle>
            <AlertDescription>{t("pausedHelp")}</AlertDescription>
          </Alert>
        )}

        {/* Players */}
        <Section title={t("players")}>
          <PlayersPicker
            opponent={opponent}
            onOpponent={setOpponent}
            organize={organize}
            onOrganize={setOrganize}
            me={me}
            playerA={{
              input: playerAInput,
              onChange: setPlayerAInput,
              onResolved: onResolvedA,
              error: err(errors.playerA, attempted || playerAInput !== ""),
            }}
            playerB={{
              input: playerBInput,
              onChange: setPlayerBInput,
              onResolved: onResolvedB,
              error: err(errors.playerB, attempted || playerBInput !== ""),
            }}
            notConnected={
              !organize && errors.playerA === "notConnected" && attempted ? tErr("notConnected") : undefined
            }
          />
        </Section>

        {/* Format */}
        <Section title={t("winsNeeded")}>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("decrease")}
              disabled={winsNeeded <= 1}
              onClick={() => setWinsNeeded((w) => Math.max(1, w - 1))}
            >
              <Minus />
            </Button>
            <Input
              type="number"
              min={1}
              max={maxWins}
              value={winsNeeded}
              onChange={(e) => setWinsNeeded(Number(e.target.value))}
              className="w-20 text-center"
              aria-label={t("winsNeeded")}
              aria-invalid={!!errors.winsNeeded}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label={t("increase")}
              disabled={winsNeeded >= maxWins}
              onClick={() => setWinsNeeded((w) => Math.min(maxWins, w + 1))}
            >
              <Plus />
            </Button>
          </div>
          {/* the goal in words, with the chosen number */}
          {winsNeeded >= 1 && winsNeeded <= maxWins && (
            <p className="flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm">
              <span>
                {t.rich("winsGoal", {
                  count: winsNeeded,
                  b: (chunks) => <strong className="text-base text-brand">{chunks}</strong>,
                })}
              </span>
              <Trophy className="size-5 shrink-0 text-amber-600 dark:text-amber-400" />
            </p>
          )}
          {errors.winsNeeded && <p className="text-xs text-destructive">{tErr(errors.winsNeeded)}</p>}
        </Section>

        {/* Mode */}
        <Section title={t("mode")}>
          <RadioGroup
            value={String(mode)}
            onValueChange={(v) => setMode(Number(v) as CreateForm["mode"])}
            className="grid gap-3 sm:grid-cols-2"
          >
            {([Mode.Enjoy, Mode.Friction] as const).map((m) => (
              <Label
                key={m}
                htmlFor={`mode-${m}`}
                className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary"
              >
                <RadioGroupItem id={`mode-${m}`} value={String(m)} className="mt-0.5" />
                <span className="grid gap-1">
                  <span className="font-medium">{m === Mode.Enjoy ? t("modeEnjoy") : t("modeFriction")}</span>
                  <span className="text-xs text-muted-foreground">
                    {m === Mode.Enjoy
                      ? t("modeEnjoyHelp")
                      : t("modeFrictionHelp", { fee: fmt.percentFromBps(factory.frictionFeeBps) })}
                  </span>
                </span>
              </Label>
            ))}
          </RadioGroup>

          {mode === Mode.Friction && (
            <div className="grid gap-1.5">
              <Label htmlFor="seed">{t("seed")}</Label>
              <Input
                id="seed"
                inputMode="decimal"
                placeholder="0"
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                aria-invalid={!!errors.seed}
                className="max-w-48"
              />
              <p className="text-xs text-muted-foreground">
                {t("seedHelp", { min: fmt.eth(factory.minContribution) })}
              </p>
              {errors.seed && (
                <p className="text-xs text-destructive">
                  {tErr(errors.seed, { min: fmt.eth(factory.minContribution) })}
                </p>
              )}
              {solo && (
                <p className="flex gap-1.5 text-xs text-muted-foreground">
                  <Info className="size-3.5 shrink-0" />
                  {t("soloFrictionHelp", { fee: fmt.percentFromBps(factory.frictionFeeBps) })}
                </p>
              )}
            </div>
          )}
        </Section>

        {/* Timing */}
        <Section title={t("timing")}>
          {!solo && (
            <PresetPicker
              label={t("moveTimeout")}
              help={t("moveTimeoutHelp")}
              presets={MOVE_TIMEOUT_PRESETS}
              value={moveTimeout}
              onChange={setMoveTimeout}
              format={fmt.duration}
              error={err(errors.moveTimeout)}
            />
          )}
          {!args.soloSelf && (
            <PresetPicker
              label={t("acceptTimeout")}
              help={t("acceptTimeoutHelp")}
              presets={ACCEPT_TIMEOUT_PRESETS}
              value={acceptTimeout}
              onChange={setAcceptTimeout}
              format={fmt.duration}
              error={err(errors.acceptTimeout)}
            />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <DateTimeField
              id="start"
              label={t("start")}
              value={args.start}
              overridden={startOverride !== null}
              onChange={setStartOverride}
              resetLabel={t("resetDefault")}
              help={startOverride === null ? t("startDefaultHelp") : undefined}
              error={err(errors.start)}
            />
            <DateTimeField
              id="end"
              label={t("end")}
              value={args.end}
              overridden={endOverride !== null}
              onChange={setEndOverride}
              resetLabel={t("resetDefault")}
              help={endOverride === null ? (solo ? t("endDefaultSolo") : t("endDefault2p")) : undefined}
              error={err(errors.end)}
            />
          </div>
        </Section>

        <TxButton type="submit" size="lg" pending={isPending} disabled={!factory.isActive}>
          {isPending ? t("submitting") : t("submit")}
        </TxButton>
        {attempted && hasErrors(errors) && <p className="text-sm text-destructive">{t("fixErrors")}</p>}
      </form>

      <CreateSummary args={args} factory={factory} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function PresetPicker({
  label,
  help,
  presets,
  value,
  onChange,
  format,
  error,
}: {
  label: string;
  help: string;
  presets: readonly number[];
  value: number;
  onChange: (v: number) => void;
  format: (s: number) => string;
  error?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label>{label}</Label>
      <ToggleGroup
        type="single"
        variant="outline"
        value={String(value)}
        onValueChange={(v) => v && onChange(Number(v))}
        className="flex-wrap"
      >
        {presets.map((p) => (
          <ToggleGroupItem key={p} value={String(p)}>
            {format(p)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="text-xs text-muted-foreground">{help}</p>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function DateTimeField({
  id,
  label,
  value,
  overridden,
  onChange,
  resetLabel,
  help,
  error,
}: {
  id: string;
  label: string;
  value: number;
  overridden: boolean;
  onChange: (v: number | null) => void;
  resetLabel: string;
  help?: string;
  error?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {overridden && (
          <button type="button" className="text-xs text-muted-foreground underline" onClick={() => onChange(null)}>
            {resetLabel}
          </button>
        )}
      </div>
      <Input
        id={id}
        type="datetime-local"
        value={toDateTimeLocal(value)}
        onChange={(e) => onChange(fromDateTimeLocal(e.target.value))}
        aria-invalid={!!error}
      />
      {help && <p className="text-xs text-muted-foreground">{help}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="flex flex-col gap-6">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 w-full" />
        ))}
      </div>
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
