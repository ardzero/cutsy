import {
	Logo,
	NavHighlight,
	navRow,
	footButton,
	footButtonBase,
	FOOT_ICON_SIZE,
} from "../../../../desktop/src/mainview/app/SidebarParts";
import { CampaignSteps } from "../../../../desktop/src/mainview/screens/campaigns/CampaignSteps";
import { CampaignTile } from "../../../../desktop/src/mainview/screens/campaigns/CampaignTile";
import { JobHeading } from "../../../../desktop/src/mainview/screens/jobs/JobHeading";
import { StyleGrid } from "../../../../desktop/src/mainview/screens/styles/StyleGrid";
import { CAP_PRESETS } from "../../../../desktop/src/mainview/lib/style-presets";
import { renderToStaticMarkup } from "react-dom/server";
import { HomeLayout } from "../../../../desktop/src/mainview/screens/home/HomeLayout";
import {
	Button,
	Icon,
	SectionHead,
	TextInput,
	Card,
	Page,
	SearchInput,
} from "../../../../desktop/src/mainview/ui/kit";
import lake from "@/assets/streams/lake.jpg";
import arcade from "@/assets/streams/arcade.jpg";
import night from "@/assets/streams/night.jpg";
import studio from "@/assets/streams/studio.jpg";
import ridge from "@/assets/streams/ridge.jpg";

export const streams = [
	{ name: "Alpine", game: "Exploring the Dolomites", viewers: "12.8K", image: lake },
	{ name: "ByteRush", game: "Retro gaming", viewers: "8.2K", image: arcade },
	{ name: "Luna", game: "After dark", viewers: "6.4K", image: night },
	{ name: "RoomTone", game: "Studio sessions", viewers: "4.7K", image: studio },
	{ name: "Northbound", game: "On the trail", viewers: "3.5K", image: ridge },
];

const Sidebar = () => (
	<aside
		aria-label="Sidebar"
		className="flex w-[240px] flex-none flex-col overflow-hidden max-lg:w-16"
	>
		<div className="text-dim flex h-9 items-center gap-2 px-3 max-lg:hidden">
			<span className="size-3.5 rounded-full bg-[#ff605c]" />
			<span className="size-3.5 rounded-full bg-[#ffbd44]" />
			<span className="size-3.5 rounded-full bg-[#00ca4e]" />
			<button id="collapse" aria-label="Toggle sidebar" className="rounded-md p-1 hover:bg-muted">
				<Icon name="sidebar" className="size-4 -scale-x-100" />
			</button>
			<button id="prev" aria-label="Go back" className="ml-auto p-1 disabled:opacity-30">
				<Icon name="arrowr" className="size-4 rotate-180" />
			</button>
			<button id="forward" aria-label="Go forward" className="p-1 disabled:opacity-30">
				<Icon name="arrowr" className="size-4" />
			</button>
		</div>
		<Logo className="mr-0 px-3.5 pt-1 pb-2.5 max-lg:hidden" />
		<div className="bg-strong text-dim mx-1.5 flex h-[30px] items-center gap-2.5 rounded-[9px] px-2 max-lg:hidden">
			<Icon name="search" className="size-3.5" />
			<TextInput
				id="search"
				aria-label="Search videos and streamers"
				type="search"
				placeholder="Search..."
				className="h-6 min-w-0 border-0 bg-transparent p-0 text-[13px] shadow-none"
			/>
		</div>
		<nav aria-label="Demo pages" className="relative grid content-start gap-0.5 px-1.5 py-2">
			<NavHighlight index={0} />
			{(["home", "videos", "streamers", "campaigns", "styles"] as const).map((icon, index) => {
				const label = ["Home", "All videos", "Streamers", "Campaigns", "Styles"][index];
				return (
					<button
						type="button"
						key={icon}
						data-page={icon}
						aria-label={label}
						title={label}
						className={navRow}
						aria-current={index === 0 ? "page" : undefined}
					>
						<Icon name={icon} className="size-4" />
						<span>{label}</span>
					</button>
				);
			})}
		</nav>
		<div className="demo-footer mt-auto flex flex-col gap-1 px-1.5 pb-3">
			<div className="border-line mx-1.5 grid gap-2.5 border-b pb-3 max-lg:hidden">
				<div className="grid gap-1">
					<b className="flex items-center gap-1.5 text-xs font-semibold">
						<Icon name="bolt" className="size-3.5" />
						Add your AI key
					</b>
					<p className="text-dim text-xs">Cutsy can't make clips or record until you do.</p>
				</div>
				<Button size="sm" variant="primary" popoverTarget="ai-info">
					Add AI key
				</Button>
			</div>
			<div className="flex items-center justify-between max-lg:flex-col">
				<div className="flex gap-0.5 max-lg:flex-col">
					<button popoverTarget="menu-info" aria-label="Menu" className={footButton}>
						<Icon name="menu" className="size-[19px]" />
					</button>
					<button popoverTarget="settings-info" aria-label="Settings" className={footButton}>
						<Icon name="settings" className={FOOT_ICON_SIZE.settings} />
					</button>
					<button popoverTarget="ai-info" aria-label="AI" className={footButton}>
						<Icon name="ai" className={FOOT_ICON_SIZE.ai} />
					</button>
				</div>
				<div className="flex items-center max-lg:flex-col">
					<a
						href="/whats-new"
						target="_top"
						aria-label="What's new"
						className={footButtonBase + " text-rec w-7"}
					>
						<Icon name="update" className="size-6" />
					</a>
					<button
						popoverTarget="notifications-info"
						aria-label="Notifications"
						className={footButton}
					>
						<Icon name="bell" />
					</button>
				</div>
			</div>
		</div>
		<div popover="auto" id="menu-info">
			<a href="/docs" target="_top">
				Docs
			</a>
			<a href="/whats-new" target="_top">
				What's new
			</a>
		</div>
		<div popover="auto" id="settings-info">
			<b>Preview settings</b>
			<label>
				<input type="checkbox" id="motion" defaultChecked /> Animate page changes
			</label>
		</div>
		<div popover="auto" id="ai-info">
			<b>AI setup</b>Connect your provider in the desktop app. This preview only uses sample clips.
			<a href="/#download" target="_top">
				Download Cutsy
			</a>
		</div>
		<div popover="auto" id="notifications-info">
			<b>Notifications</b>No new notifications
		</div>
	</aside>
);

const Composer = () => (
	<div className="border-line-2 focus-within:border-fg/40 overflow-hidden rounded-2xl border bg-muted">
		<div className="flex h-16 items-center gap-3 px-4">
			<Icon name="link" className="text-dim size-[18px]" />
			<TextInput
				id="link"
				aria-label="Video link (preview only)"
				autoComplete="off"
				placeholder="Paste a YouTube, Twitch or Kick video link"
				className="h-full flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none"
			/>
		</div>
		<div className="border-line flex items-center gap-2 border-t p-2">
			<Button id="sample" icon="play" className="rounded-full">
				Try sample
			</Button>
			<Button id="pick" variant="ghost" className="text-text">
				<Icon name="user" />
				<span id="creator">No streamer</span>
				<Icon name="caret" />
			</Button>
			<Button id="style" variant="ghost" className="text-text">
				<span className="rounded bg-black p-1 text-[10px] font-bold text-yellow-300">Aa</span>Style{" "}
				<span id="preset">Bounce</span>
				<Icon name="refresh" />
			</Button>
			<Button id="make" className="ml-auto" variant="primary" icon="scissors">
				Make clips
			</Button>
		</div>
	</div>
);

type Samples = { images: string[] };

const Tabs = ({ name }: { name: "streamers" | "campaigns" }) => (
	<div className="sticky top-0 z-20 flex h-12 gap-1 px-4">
		<div aria-hidden="true" className="topbar-fill">
			<span />
			<span />
			<span />
			<span />
		</div>
		<button data-tab="find" aria-pressed="true">
			<Icon name="search" />
			Find {name}
		</button>
		<button data-tab="mine" aria-pressed="false">
			<Icon name={name === "streamers" ? "user" : "money"} />
			My {name}
		</button>
	</div>
);

const Videos = ({ images }: Samples) => (
	<Page className="grid gap-6">
		<div id="video-composer" />
		{streams.slice(0, 2).map(({ name, game }, i) => (
			<section key={name} className="border-line grid gap-4 border-b pb-6">
				<div className="flex items-start gap-4">
					<JobHeading
						title={game}
						thumb={images[i]}
						duration={3965 + i * 621}
						meta={name + " · 4 clips · Completed"}
						url
					/>
				</div>
				<div className="grid grid-cols-4 gap-4">
					{[0, 1, 2, 3].map((n) => (
						<button
							key={n}
							data-clip={i}
							className="group border-line hover:border-line-2 overflow-hidden rounded-2xl border bg-muted text-left"
						>
							<span className="relative block aspect-[9/16] overflow-hidden">
								<img
									alt=""
									src={images[i]}
									className="size-full object-cover transition-transform group-hover:scale-105"
									style={{ objectPosition: n * 32 + "% center" }}
								/>
								<span className="absolute top-2 left-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px]">
									#{n + 1}
								</span>
								<span className="absolute top-2 right-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px]">
									0:{22 + n * 7}
								</span>
								<b className="absolute inset-x-0 bottom-1/4 text-center text-lg text-yellow-300 uppercase drop-shadow-lg">
									{i ? "One more round" : "What a view"}
								</b>
							</span>
							<span className="flex items-center justify-between p-3 text-[13px] font-semibold">
								Clip {n + 1}
								<Icon name="play" />
							</span>
						</button>
					))}
				</div>
			</section>
		))}
	</Page>
);

const Streamers = ({ images }: Samples) => (
	<>
		<Tabs name="streamers" />
		<Page className="grid gap-9">
			<div data-find className="grid gap-9">
				<div className="flex items-center gap-3">
					<SearchInput
						id="find-stream"
						label="Search streamers"
						placeholder="Search any streamer: Alpine, ByteRush, Luna"
					/>
					<button data-kind="gaming">Gaming</button>
					<button data-kind="all" aria-pressed="true">
						Everything
					</button>
					<Button id="refresh" size="sm">
						Refresh
					</Button>
				</div>
				<div id="stream-stage" />
				<section>
					<SectionHead title="All live streams" />
					<div className="grid grid-cols-3 gap-3">
						{streams.map(({ name, game, viewers }, i) => (
							<button
								key={name}
								data-channel={i}
								className="border-line hover:border-line-2 overflow-hidden rounded-2xl border bg-muted text-left"
							>
								<img src={images[i]} alt="" className="aspect-video w-full object-cover" />
								<span className="block p-3">
									<b>{name}</b>
									<span className="text-dim block text-xs">
										{game} · {viewers} watching
									</span>
								</span>
							</button>
						))}
					</div>
					<p id="no-stream" hidden>
						No matching streams.
					</p>
				</section>
			</div>
			<div data-mine hidden>
				<b>2 streamers</b>
				<Card className="mt-3">
					<table className="w-full text-left text-[13px]">
						<thead className="text-dim text-xs">
							<tr>
								{["Streamer", "Now", "Auto-record", "Campaign", "Videos", "Clips"].map((label) => (
									<th key={label} className="px-4 py-3">
										{label}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{streams.slice(0, 2).map(({ name, viewers }, i) => (
								<tr key={name} className="border-line border-t">
									<td className="p-4">
										<button data-clip={i} className="flex items-center gap-2">
											<img src={images[i]} alt="" className="size-7 rounded-full object-cover" />
											{name}
										</button>
									</td>
									<td className="p-4">Live, {viewers}</td>
									<td className="p-4">
										<input type="checkbox" aria-label={"Auto-record " + name} defaultChecked={!i} />
									</td>
									<td className="p-4">{i ? "None" : "Alpine"}</td>
									<td className="p-4">1</td>
									<td className="p-4">4</td>
								</tr>
							))}
						</tbody>
					</table>
				</Card>
			</div>
		</Page>
	</>
);

const Campaigns = ({ images }: Samples) => (
	<>
		<Tabs name="campaigns" />
		<Page className="grid gap-5">
			<div data-find className="grid gap-5">
				<CampaignSteps picked={0} ready={false} made={0} />
				<div className="flex items-center gap-3">
					<SearchInput
						label="Search campaigns"
						id="find-campaign"
						placeholder="Search campaigns or brands"
					/>
					<select
						id="sort"
						aria-label="Sort campaigns"
						className="border-line h-9 rounded-lg border bg-muted px-3"
					>
						<option>Most popular</option>
						<option>Highest pay</option>
						<option>Most budget left</option>
					</select>
					<span className="text-dim text-xs">5 sample campaigns, paid per 1K views</span>
				</div>
			</div>
			<div id="offers" className="grid grid-cols-3 gap-3">
				{streams.map(({ name, game }, i) => {
					const rate = [2, 4, 1, 3, 5][i],
						left = [3500, 2600, 4120, 8200, 1440][i];
					return (
						<div key={name} data-rate={rate} data-left={left}>
							<CampaignTile
								image={<img alt="" className="size-full object-cover" src={images[i]} />}
								row={{
									pool: false,
									brand: name,
									verified: true,
									title: game,
									about: "Share the best moments from " + name + "’s streams.",
									rate,
									left,
									spent: 10000 - left,
									budget: 10000,
									platforms: ["TikTok", "Shorts"],
								}}
							>
								<Button size="sm" data-clip={i}>
									Open
									<Icon name="upright" />
								</Button>
								<Button
									size="sm"
									className="flex-1"
									variant="primary"
									data-add={name}
									aria-pressed="false"
								>
									<Icon name="plus" />
									<span>Add</span>
								</Button>
							</CampaignTile>
						</div>
					);
				})}
			</div>
			<p id="no-campaign" hidden>
				No campaigns here yet.
			</p>
		</Page>
	</>
);

const Styles = ({ images }: Samples) => (
	<Page className="grid gap-6">
		<div className="flex justify-end gap-2">
			<Button size="sm" id="change-video" icon="video">
				Preview video
			</Button>
			<Button size="sm" variant="primary" icon="plus" popoverTarget="style-editor">
				New style
			</Button>
		</div>
		<form id="style-editor" popover="auto">
			<b>New style</b>
			<label>
				Style name
				<TextInput name="title" required maxLength={16} defaultValue="My style" />
			</label>
			<label className="flex items-center justify-between">
				Caption color
				<input type="color" name="color" defaultValue="#ffdf35" />
			</label>
			<Button type="submit" variant="primary">
				Preview style
			</Button>
		</form>
		<StyleGrid title="Ready-made">
			{CAP_PRESETS.map(([name, look]) => (
				<article key={name} className="grid min-w-0 gap-2">
					<button
						data-style={name}
						data-color={"#" + look.hi}
						aria-label={"Preview " + name}
						className="border-line hover:border-fg relative aspect-[9/16] overflow-hidden rounded-xl border"
					>
						<img src={images[0]} alt="" className="size-full object-cover brightness-75" />
						<b
							className="absolute inset-x-0 mx-auto w-fit max-w-full px-1 leading-tight text-white drop-shadow-lg"
							style={{
								top: (look.y ?? 58) + "%",
								fontSize: (look.size ?? 100) / 6,
								textTransform: look.upper ? "uppercase" : "none",
								background: look.bg ? "#" + look.bgc : undefined,
							}}
						>
							<span style={{ color: "#" + look.hi }}>Clip</span> {look.per === 1 ? "" : "this"}
						</b>
					</button>
					<b>{name}</b>
					<Button size="sm" variant="ghost" className="justify-start px-0" data-default={name}>
						Make default
					</Button>
				</article>
			))}
		</StyleGrid>
	</Page>
);

// Only static markup crosses into the browser. No React runtime or desktop bridge.
export const renderDemo = (images: string[]) =>
	renderToStaticMarkup(
		<div className="bg-bg flex h-full">
			<Sidebar />
			<main className="m-1 min-w-0 flex-1 overflow-y-auto rounded-lg bg-[#171717]">
				<div id="home" data-screen>
					<HomeLayout
						composer={
							<div id="home-composer">
								<div id="composer">
									<Composer />
								</div>
							</div>
						}
					>
						<div id="home-stage">
							<section id="stage">
								<SectionHead title="Trending live now" live>
									<Button id="next" size="sm">
										Next stream <Icon name="arrowr" />
									</Button>
								</SectionHead>
								<div
									id="stage-grid"
									className="grid grid-cols-[minmax(0,1fr)_210px] gap-3 lg:grid-cols-[minmax(0,1fr)_260px]"
								>
									<div className="border-line overflow-hidden rounded-2xl border bg-muted">
										<div className="relative aspect-video">
											<Button
												aria-label="Preview sample clip"
												id="play"
												variant="ghost"
												className="group absolute inset-0 z-10 size-full rounded-none hover:bg-transparent"
											>
												<span className="rounded-full bg-black/60 p-4 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
													<Icon name="play" />
												</span>
											</Button>
											<img
												id="featured"
												className="size-full object-cover"
												src={images[0]}
												alt=""
											/>
											<output
												id="caption"
												hidden
												className="absolute inset-x-0 bottom-10 text-center text-3xl font-extrabold text-white drop-shadow-[0_2px_4px_black]"
											></output>
										</div>
										<div className="flex items-center gap-3 p-3">
											<span className="rounded bg-white px-2 py-1 text-xs font-bold text-black">
												LIVE
											</span>
											<div className="min-w-0 flex-1">
												<b id="name">{streams[0].name}</b>
												<p id="details" className="text-dim truncate text-xs">
													{streams[0].viewers} watching · {streams[0].game}
												</p>
											</div>
											<Button variant="primary" id="select" icon="plus">
												Use stream
											</Button>
										</div>
									</div>
									<div
										id="rail"
										className="border-line flex flex-col gap-1.5 rounded-2xl border bg-muted p-2.5"
									>
										<h4 className="text-dim px-1 pb-1 text-xs font-semibold">More live now</h4>
										{streams.map(({ name, game, viewers }, i) => (
											<Button
												key={name}
												data-stream={name}
												data-title={game}
												data-viewers={viewers}
												hidden={i === 0}
												variant="ghost"
												className="text-text h-auto justify-start gap-2.5 rounded-xl p-1.5 text-left"
											>
												<img className="h-12 w-20 rounded-lg object-cover" alt="" src={images[i]} />
												<span className="min-w-0">
													<b className="block truncate text-[13px] font-medium">{name}</b>
													<span className="text-dim block truncate text-[11px]">{game}</span>
												</span>
											</Button>
										))}
									</div>
								</div>
							</section>
						</div>
					</HomeLayout>
				</div>
				<section id="videos" data-screen hidden>
					<Videos images={images} />
				</section>
				<section id="streamers" data-screen hidden>
					<Streamers images={images} />
				</section>
				<section id="campaigns" data-screen hidden>
					<Campaigns images={images} />
				</section>
				<section id="styles" data-screen hidden>
					<Styles images={images} />
				</section>
				<section id="results" data-screen hidden className="p-8">
					<div className="mb-6 flex items-center justify-between">
						<h2 className="text-3xl font-semibold">Search results</h2>
						<Button id="back" icon="home">
							Back to Home
						</Button>
					</div>
					<div className="grid gap-2">
						{streams.map(({ name, game }, i) => (
							<Button
								key={name}
								data-result={i}
								variant="ghost"
								className="text-text h-auto justify-start gap-4 bg-muted p-3"
							>
								<img alt="" className="h-16 w-28 rounded-lg object-cover" src={images[i]} />
								<span className="text-base font-semibold">{name}</span>
								<span className="text-dim">{game}</span>
								<Icon name="arrowr" className="ml-auto size-5" />
							</Button>
						))}
						<p id="empty" hidden>
							No matching samples. Try another search.
						</p>
					</div>
				</section>
			</main>
		</div>,
	);
