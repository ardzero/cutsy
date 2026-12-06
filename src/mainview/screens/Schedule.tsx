import { navigate } from "../lib/store";
import { Button, DisabledNote, Icon } from "../ui/kit";

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/* Scheduling posts needs connected apps, which Cutsy does not offer yet. The page keeps
   the reference layout as a clearly disabled preview instead of a fake working calendar. */
export const Schedule = () => (
	<div className="mx-auto grid max-w-[1280px] gap-5 px-8 pt-7 pb-16">
		<DisabledNote>
			Scheduling posts to YouTube, TikTok and Instagram is not available in Cutsy yet.
			Your clips are ready to download from All videos, with their post text ready to
			copy.
		</DisabledNote>
		<div className="flex flex-wrap items-center gap-2" aria-disabled="true">
			<Button size="sm" disabled aria-label="Previous week">
				<Icon name="caret" className="size-4 rotate-90" />
			</Button>
			<Button size="sm" disabled>
				This week
			</Button>
			<Button size="sm" disabled aria-label="Next week">
				<Icon name="caret" className="size-4 -rotate-90" />
			</Button>
			<span className="grow" />
			<Button size="sm" variant="primary" icon="plus" disabled>
				Schedule a clip
			</Button>
		</div>
		<div
			aria-hidden="true"
			className="grid grid-cols-7 overflow-hidden rounded-2xl border border-line opacity-60"
		>
			{DAYS.map((day) => (
				<div key={day} className="min-h-[320px] border-r border-line p-3 last:border-r-0">
					<div className="text-xs font-semibold text-dim">{day}</div>
				</div>
			))}
		</div>
		<div>
			<Button size="sm" icon="film" onClick={() => navigate({ view: "library" })}>
				Open All videos
			</Button>
		</div>
	</div>
);
