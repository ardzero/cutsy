import { navigate } from "../../lib/store";
import { cx } from "../../lib/cx";
import { Button, Card, Icon } from "../../ui/kit";
import { useCampaignLibrary, type CreatorRow } from "../../app/data";
import { CampaignBadge } from "../campaigns/parts";
import { updateCreator } from "./ClipsTab";

const usd = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;

const rowClass = (on: boolean, off = false) =>
	cx("flex items-center gap-3 rounded-xl border p-3", {
		"border-fg bg-muted": on,
		"border-line": !on,
		"opacity-60": off,
	});

export const CampaignTab = ({ creator }: { creator: CreatorRow }) => {
	const library = useCampaignLibrary().data?.campaigns ?? [];
	const current = creator.campaign_use || "";
	const handleUse = (key: string) =>
		void updateCreator(creator.id, { campaign_use: key });
	return (
		<Card className="grid gap-4 p-5">
			<div>
				<h2 className="text-[15px] font-semibold">Campaign for {creator.name}</h2>
				<p className="mt-1 text-xs text-dim">
					New clips of {creator.name} get the campaign's logo, small text and hashtags.
				</p>
			</div>
			<div role="radiogroup" aria-label="Campaign in use" className="grid gap-2">
				<label className={rowClass(!current)}>
					<input
						type="radio"
						name="campaign-use"
						checked={!current}
						onChange={() => handleUse("")}
					/>
					<span className="grid size-8 place-items-center rounded-lg bg-strong">
						<Icon name="x" className="size-4" />
					</span>
					<span className="grid flex-1">
						<b className="text-[13px] font-semibold">No campaign</b>
						<small className="text-xs text-dim">Plain clips</small>
					</span>
				</label>
				{library.map((entry) => {
					const off = entry.ready === false;
					const rate = Number(entry.rate) || 0;
					const detail = off
						? "Needs setup before it can be used"
						: [
								rate ? `${usd(rate)} per 1K views` : "",
								`${entry.hashtags.length} hashtags`,
								entry.logo ? "logo" : "",
							]
								.filter(Boolean)
								.join(", ");
					return (
						<div key={entry.key} className={rowClass(current === entry.key, off)}>
							<label className="flex flex-1 items-center gap-3">
								<input
									type="radio"
									name="campaign-use"
									checked={current === entry.key}
									disabled={off}
									onChange={() => handleUse(entry.key)}
								/>
								<CampaignBadge campaign={entry} />
								<span className="grid flex-1">
									<b className="text-[13px] font-semibold">{entry.name}</b>
									<small className="text-xs text-dim">{detail}</small>
								</span>
							</label>
							<Button
								size="sm"
								variant={off ? "primary" : "ghost"}
								icon={off ? undefined : "cog"}
								onClick={() => navigate({ view: "campaigns", tab: entry.key })}
							>
								{off ? "Set up" : "Settings"}
							</Button>
						</div>
					);
				})}
			</div>
			<div className="flex flex-wrap gap-2">
				<Button
					size="sm"
					icon="search"
					onClick={() => navigate({ view: "campaigns", tab: "find" })}
				>
					Find campaigns
				</Button>
				<Button
					size="sm"
					variant="ghost"
					onClick={() => navigate({ view: "campaigns", tab: "mine" })}
				>
					Manage my campaigns
				</Button>
			</div>
		</Card>
	);
};
