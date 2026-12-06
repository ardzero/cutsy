import { Composer } from "./composer/Composer";
import { JobList } from "./jobs/JobList";

export const Library = () => (
	<div className="mx-auto grid w-full max-w-[1180px] gap-6 px-7 pt-5 pb-14">
		<Composer variant="compact" />
		<JobList />
	</div>
);
