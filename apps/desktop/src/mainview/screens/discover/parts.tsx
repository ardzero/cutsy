import { useState } from "react";
import type { DiscoveryRow } from "../../../shared/discover";
import { api } from "../../lib/api";
import { useLive, invalidateResources } from "../../lib/resource";
import {
	createStore,
	useStore,
	navigate,
	refreshSnapshot,
	runSafe,
	toast,
	act,
} from "../../lib/store";
import { cn } from "cn";
import {
	Avatar,
	Button,
	Icon,
	Skeleton,
	Skeletons,
	SkeletonText,
	LiveDot,
	buttonClass,
} from "../../ui/kit";
import { Modal } from "../../ui/dialog";
import { useRemoteImage } from "../../app/remote";
import {
	useCreators,
	formatCount,
	PLATFORM_NAMES,
	type CreatorRow,
} from "../../app/data";

/* Discovery data: famous streamers and who is live right now. */
export const useFamous = () =>
	useLive(
		"discover:famous",
		async () => (await api.discovery({ action: "famous" })) ?? [],
	);
export const useLiveStreams = (lang = "en", kind: "gaming" | "all" = "gaming") =>
	useLive(
		`discover:live:${lang}:${kind}`,
		async () => (await api.discovery({ action: "live", lang, kind })) ?? [],
	);
export const useDiscoverCatalog = () =>
	useLive(
		"discover:catalog",
		async () => (await api.discovery({ action: "catalog" })) ?? { langs: {}, groups: {} },
	);
export const retryDiscovery = () => invalidateResources("discover:");

const channelKey = (url: string) =>
	url
		.toLowerCase()
		.replace(/^https?:\/\/(www\.)?/, "")
		.replace(/\/$/, "");

// A live row from the "live" list carries its stream fields at the top level.
const streamRow = (row: DiscoveryRow): DiscoveryRow =>
	row.live
		? row
		: {
				...row,
				live: {
					platform: row.platform || "twitch",
					viewers: row.viewers ?? 0,
					game: row.game ?? "",
					title: row.title ?? "",
					thumb: row.thumb ?? "",
					gated: row.gated,
				},
			};

/* Famous streamers who are live first, then the biggest streams this minute, nobody twice. */
export const trendingRows = (famous: DiscoveryRow[], live: DiscoveryRow[]) => {
	const famousLive = famous.filter((row) => row.live);
	const seen = new Set(
		famousLive.flatMap((row) => Object.values(row.channels).map(channelKey)),
	);
	const top = live
		.map(streamRow)
		.filter(
			(row) => !Object.values(row.channels).some((url) => seen.has(channelKey(url))),
		);
	return [...famousLive, ...top];
};

export const findMine = (row: DiscoveryRow, creators: CreatorRow[]) => {
	const wanted = new Set(Object.values(row.channels).map(channelKey));
	return creators.find((creator) =>
		Object.values(creator.channels ?? {}).some((url) => wanted.has(channelKey(url))),
	);
};

const channelLink = (row: DiscoveryRow) =>
	row.channels[row.live?.platform ?? ""] || Object.values(row.channels)[0] || "";

const platformName = (row: DiscoveryRow) =>
	PLATFORM_NAMES[row.live?.platform || Object.keys(row.channels)[0] || ""] ||
	"their channel";

/* Follow flow: add the streamer, then ask once about recording. */
type FollowState = {
	row: DiscoveryRow;
	creator: CreatorRow;
	existed: boolean;
} | null;
const followStore = createStore<FollowState>(null);
const peekStore = createStore<DiscoveryRow | null>(null);

export const peekStreamer = (row: DiscoveryRow) => peekStore.set(row);

export const followStreamer = (row: DiscoveryRow) =>
	runSafe(async () => {
		const result = await api.creator({
			action: "follow",
			name: row.name,
			channels: row.channels,
			record: false,
			liveOn: row.live?.platform ?? "",
		});
		await refreshSnapshot();
		invalidateResources("snapshot:");
		const alreadyAuto = result.existed && Boolean(result.creator.auto_watch) && !row.live;
		if (!result.recording && !alreadyAuto)
			followStore.set({ row, creator: result.creator, existed: result.existed });
		navigate({ view: "creator", id: result.creator.id, tab: "clips" });
	});

const StreamerPicture = ({
	row,
	className,
}: {
	row: DiscoveryRow;
	className: string;
}) => {
	const src = useRemoteImage(row.pic);
	return <Avatar name={row.name} src={src} className={className} />;
};

export const RemoteImage = ({
	path,
	className,
}: {
	path?: string;
	className?: string;
}) => {
	const src = useRemoteImage(path);
	return src ? (
		<img src={src} alt="" loading="lazy" className={cn("object-cover", className)} />
	) : (
		<span aria-hidden="true" className={cn("block bg-strong", className)} />
	);
};

const LiveBadge = () => (
	<span className="inline-flex items-center gap-1 rounded-md bg-fg px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-ink">
		<span className="size-1.5 animate-pulse-dot rounded-full bg-ink" />
		LIVE
	</span>
);

/* The button under every streamer: what saving them means right now. */
export const FollowButton = ({
	row,
	size = "sm",
}: {
	row: DiscoveryRow;
	size?: "sm" | "md";
}) => {
	const creators = useCreators().data ?? [];
	const [busy, setBusy] = useState(false);
	const mine = findMine(row, creators);
	const handleOpen = () =>
		mine && navigate({ view: "creator", id: mine.id, tab: "clips" });
	const handleFollow = async () => {
		setBusy(true);
		await followStreamer(row);
		setBusy(false);
	};
	if (mine) {
		if (mine.live_job)
			return (
				<Button size={size} onClick={handleOpen}>
					<LiveDot />
					Clipping now
				</Button>
			);
		return (
			<Button size={size} icon="check" onClick={handleOpen}>
				{mine.auto_watch
					? row.live
						? "Saved, starting soon"
						: "Records when live"
					: "Saved"}
			</Button>
		);
	}
	return (
		<Button
			size={size}
			variant={row.live ? "primary" : "default"}
			icon={row.live ? "rec" : "plus"}
			disabled={busy}
			onClick={handleFollow}
		>
			{row.live ? "Start clipping live" : "Save streamer"}
		</Button>
	);
};

/* A live stream as a card: thumbnail with viewers, and the follow button. */
export const LiveStreamCard = ({ row }: { row: DiscoveryRow }) => {
	const live = row.live!;
	const handlePeek = () => peekStreamer(row);
	return (
		<article className="group overflow-hidden rounded-2xl border border-line bg-muted">
			<button
				type="button"
				onClick={handlePeek}
				aria-label={`Watch ${row.name}`}
				className="relative block aspect-video w-full overflow-hidden text-left"
			>
				<RemoteImage
					path={live.thumb || row.cover}
					className="size-full transition-transform duration-300 group-hover:scale-[1.03]"
				/>
				<span className="absolute top-2 left-2 flex items-center gap-1.5">
					<LiveBadge />
					<span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">
						{formatCount(live.viewers)} watching
					</span>
				</span>
				<span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-linear-to-t from-black/75 to-transparent px-3 pt-8 pb-2.5 text-white">
					<StreamerPicture row={row} className="size-7 text-[11px]" />
					<span className="min-w-0">
						<b className="block truncate text-[13px] font-semibold">{row.name}</b>
						<span className="block truncate text-[11px] opacity-80">
							{live.game || "Live now"}
						</span>
					</span>
				</span>
			</button>
			<div className="grid grid-cols-1 gap-2 p-2.5">
				<span className="truncate text-xs text-dim" title={live.title}>
					{live.title || "No title"}
				</span>
				<FollowButton row={row} />
			</div>
		</article>
	);
};

/* An offline famous streamer: cover, followers and the save button. */
export const FamousCard = ({ row }: { row: DiscoveryRow }) => {
	const handlePeek = () => peekStreamer(row);
	return (
		<article className="overflow-hidden rounded-2xl border border-line bg-muted">
			<button
				type="button"
				onClick={handlePeek}
				aria-label={`See ${row.name}`}
				className="block h-20 w-full overflow-hidden"
			>
				<RemoteImage path={row.cover} className="size-full opacity-80" />
			</button>
			<div className="grid grid-cols-1 gap-2.5 p-3 pt-0">
				<div className="flex min-w-0 items-start gap-2.5">
					<StreamerPicture
						row={row}
						className="relative -mt-5 size-11 border-2 border-bg text-sm"
					/>
					<div className="min-w-0 pt-1.5">
						<b className="block truncate text-[13px] font-semibold" title={row.name}>
							{row.name}
						</b>
						<span className="block truncate text-[11px] text-fg/80">
							{row.followers ? `${formatCount(row.followers)} followers` : "Offline"}
						</span>
					</div>
				</div>
				<FollowButton row={row} />
			</div>
		</article>
	);
};

export const LIVE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3";
export const FAMOUS_GRID = "grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-3";

/* Placeholders with the same shape as the cards above. */
export const LiveGridSkeleton = () => (
	<Skeletons label="Loading live streams" count={6} className={LIVE_GRID}>
		<div className="overflow-hidden rounded-2xl border border-line bg-muted">
			<Skeleton className="aspect-video rounded-none bg-strong" />
			<div className="grid gap-2 p-2.5">
				<SkeletonText className="w-3/4 text-xs" />
				<Skeleton className="h-8 rounded-lg bg-strong" />
			</div>
		</div>
	</Skeletons>
);

export const FamousGridSkeleton = () => (
	<Skeletons label="Loading streamers" count={10} className={FAMOUS_GRID}>
		<div className="overflow-hidden rounded-2xl border border-line bg-muted">
			<Skeleton className="h-20 rounded-none" />
			<div className="grid gap-2.5 p-3 pt-0">
				<div className="flex items-start gap-2.5">
					<Skeleton className="relative -mt-5 size-11 flex-none rounded-full bg-strong" />
					<div className="flex-1 pt-1.5">
						<SkeletonText className="w-4/5 text-[13px]" />
						<SkeletonText className="w-3/5 text-[11px]" />
					</div>
				</div>
				<Skeleton className="h-8 rounded-lg bg-strong" />
			</div>
		</div>
	</Skeletons>
);

export const LiveStageSkeleton = ({ more = false }: { more?: boolean }) => (
	<Skeletons
		label="Loading live streams"
		className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]"
	>
		<div className="overflow-hidden rounded-2xl border border-line bg-muted">
			<Skeleton className="aspect-video rounded-none bg-strong" />
			<div className="flex items-center gap-3 p-3">
				<Skeleton className="size-9 flex-none rounded-full bg-strong" />
				<div className="flex-1">
					<SkeletonText className="w-32 text-sm" />
					<SkeletonText className="w-64 text-xs" />
				</div>
				<Skeleton className="h-9 w-40 rounded-[10px] bg-strong" />
			</div>
		</div>
		<div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-muted p-2.5">
			<h4 className="px-1 pb-1 text-xs font-semibold text-dim">More live now</h4>
			{Array.from({ length: 6 }, (_, index) => (
				<div key={index} className="flex items-center gap-2.5 p-1.5">
					<Skeleton className="h-12 w-20 flex-none rounded-lg bg-strong" />
					<div className="flex-1">
						<SkeletonText className="w-4/5 text-[13px]" />
						<SkeletonText className="w-3/5 text-[11px]" />
					</div>
				</div>
			))}
			{more && (
				<div className="mt-auto px-1 pt-1">
					<SkeletonText className="w-24" />
				</div>
			)}
		</div>
	</Skeletons>
);

export const DiscoveryNote = ({
	children,
	retry,
}: {
	children: string;
	retry?: boolean | (() => void);
}) => (
	<div className="flex flex-wrap items-center gap-3 rounded-2xl border border-dashed border-line-2 px-4 py-5 text-[13px] text-dim">
		<span className="flex-1">{children}</span>
		{retry && (
			<Button size="sm" onClick={typeof retry === "function" ? retry : retryDiscovery}>
				Try again
			</Button>
		)}
	</div>
);

/* The big stage: one stream featured, a rail of other live streams beside it.
   Third-party players are not embedded: the stage links out to the platform instead. */
export const LiveStage = ({
	rows,
	moreAction,
}: {
	rows: DiscoveryRow[];
	moreAction?: React.ReactNode;
}) => {
	const [playing, setPlaying] = useState("");
	if (!rows.length) return null;
	const current = rows.find((row) => row.key === playing) ?? rows[0]!;
	const rest = rows.filter((row) => row.key !== current.key).slice(0, 6);
	const live = current.live!;
	return (
		<div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
			<div className="overflow-hidden rounded-2xl border border-line bg-muted">
				<div className="relative aspect-video">
					<RemoteImage path={live.thumb || current.cover} className="size-full" />
					<a
						href={channelLink(current)}
						target="_blank"
						rel="noreferrer"
						className={cn(
							buttonClass("default", "md"),
							"absolute right-3 bottom-3 bg-panel backdrop-blur-xl",
						)}
					>
						Watch on {platformName(current)}
						<Icon name="upright" />
					</a>
				</div>
				<div className="flex flex-wrap items-center gap-3 p-3">
					<StreamerPicture row={current} className="size-9 text-sm" />
					<div className="min-w-0 flex-1">
						<b className="block truncate text-sm font-semibold">{current.name}</b>
						<div className="flex min-w-0 items-center gap-2 text-xs text-dim">
							<LiveBadge />
							<span className="whitespace-nowrap">
								{Number(live.viewers || 0).toLocaleString()} watching
							</span>
							<span className="truncate" title={live.title}>
								{[live.game, live.title].filter(Boolean).join(", ")}
							</span>
						</div>
					</div>
					<FollowButton row={current} size="md" />
				</div>
			</div>
			{rest.length > 0 && (
				<div className="flex flex-col gap-1.5 rounded-2xl border border-line bg-muted p-2.5">
					<h4 className="px-1 pb-1 text-xs font-semibold text-dim">More live now</h4>
					{rest.map((row) => (
						<button
							key={row.key}
							type="button"
							onClick={() => setPlaying(row.key)}
							className="flex items-center gap-2.5 rounded-xl p-1.5 text-left hover:bg-muted focus-visible:bg-muted"
						>
							<span className="relative h-12 w-20 flex-none overflow-hidden rounded-lg">
								<RemoteImage path={row.live?.thumb || row.cover} className="size-full" />
								<span className="absolute bottom-1 left-1 flex items-center gap-0.5 rounded bg-black/65 px-1 text-[10px] text-white">
									<Icon name="eye" className="size-2.5" />
									{formatCount(row.live?.viewers ?? 0)}
								</span>
							</span>
							<span className="min-w-0">
								<b className="block truncate text-[13px] font-medium">{row.name}</b>
								<span className="block truncate text-[11px] text-dim">
									{row.live?.game || "Live now"}
								</span>
							</span>
						</button>
					))}
					{moreAction && <div className="mt-auto pt-1">{moreAction}</div>}
				</div>
			)}
		</div>
	);
};

/* Global dialogs for the discovery flows. Mounted once in the app shell. */
export const DiscoveryDialogs = () => {
	const peek = useStore(peekStore);
	const follow = useStore(followStore);
	return (
		<>
			{peek && <PeekDialog row={peek} />}
			{follow && <FirstAskDialog state={follow} />}
		</>
	);
};

const PeekDialog = ({ row }: { row: DiscoveryRow }) => {
	const creators = useCreators().data ?? [];
	const mine = findMine(row, creators);
	const live = row.live;
	const link = channelLink(row);
	const handleClose = () => peekStore.set(null);
	const handleMain = async () => {
		handleClose();
		if (mine) return navigate({ view: "creator", id: mine.id, tab: "clips" });
		await followStreamer(row);
	};
	return (
		<Modal
			open
			onOpenChange={(open) => !open && handleClose()}
			title={row.name}
			size="lg"
			description={
				live
					? [live.game, live.title].filter(Boolean).join(", ") || "Live now"
					: `${row.followers ? `${formatCount(row.followers)} followers, ` : ""}offline right now`
			}
			footer={
				<>
					{link && (
						<a
							href={link}
							target="_blank"
							rel="noreferrer"
							className={buttonClass("default", "md")}
						>
							Open on {platformName(row)}
							<Icon name="upright" />
						</a>
					)}
					<Button variant="primary" icon={mine ? undefined : "plus"} onClick={handleMain}>
						{mine ? `Open ${row.name}` : `Add ${row.name}`}
					</Button>
				</>
			}
		>
			<div className="relative aspect-video overflow-hidden rounded-xl bg-strong">
				<RemoteImage path={live?.thumb || row.cover} className="size-full" />
				{live ? (
					<span className="absolute top-3 left-3 flex items-center gap-2">
						<LiveBadge />
						<span className="rounded-md bg-black/60 px-1.5 py-0.5 text-xs text-white">
							{Number(live.viewers || 0).toLocaleString()} watching
						</span>
					</span>
				) : (
					<span className="absolute inset-0 grid place-items-center text-sm font-medium text-white/80">
						Offline right now
					</span>
				)}
			</div>
		</Modal>
	);
};

const FirstAskDialog = ({ state }: { state: NonNullable<FollowState> }) => {
	const { row, creator, existed } = state;
	const [always, setAlways] = useState(true);
	const live = Boolean(row.live);
	const handleClose = () => followStore.set(null);
	const handleDone = async (record: boolean) => {
		handleClose();
		await runSafe(async () => {
			if (record) await act({ type: "startLive", creatorId: creator.id });
			if (always) {
				await api.creator({
					action: "update",
					id: creator.id,
					data: { auto_watch: true },
				});
				invalidateResources("snapshot:");
			}
			if (record)
				toast(
					`Recording ${creator.name}. Clips appear as they're made.${always ? " Their next streams are recorded too." : ""}`,
					"ok",
				);
			else if (always)
				toast(
					`${creator.name}'s streams will be recorded automatically from now on.`,
					"ok",
				);
		});
	};
	return (
		<Modal
			open
			onOpenChange={(open) => !open && handleClose()}
			size="sm"
			title={`${creator.name} ${existed ? "is in your streamers" : "is added"}`}
			description={
				live
					? `Live right now${row.live?.viewers ? `, ${Number(row.live.viewers).toLocaleString()} watching` : ""}`
					: "Offline right now"
			}
			footer={
				live ? (
					<>
						<Button onClick={() => handleDone(false)}>Not now</Button>
						<Button variant="primary" icon="rec" onClick={() => handleDone(true)}>
							Start recording
						</Button>
					</>
				) : (
					<Button variant="primary" onClick={() => handleDone(false)}>
						Done
					</Button>
				)
			}
		>
			<p className="text-[13px] text-dim">
				{live
					? "Start recording and the first clips arrive in a few minutes."
					: `${creator.name} is offline. Cutsy can start recording on its own the moment they go live.`}
			</p>
			<label
				aria-label={`Always start recording when ${creator.name} goes live`}
				className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3"
			>
				<input
					type="checkbox"
					checked={always}
					onChange={(event) => setAlways(event.target.checked)}
					className="mt-0.5 size-4 accent-current"
				/>
				<span className="grid gap-0.5">
					<span className="text-[13px] font-medium">
						Always start recording when {creator.name} goes live
					</span>
					<small className="text-xs text-dim">
						Cutsy checks every two minutes. You can turn this off in Setup.
					</small>
				</span>
			</label>
		</Modal>
	);
};
