import type { ReactNode } from "react";
import { Page } from "../../ui/kit";

export const HomeLayout = ({
	composer,
	children,
}: {
	composer: ReactNode;
	children: ReactNode;
}) => (
	<Page className="grid gap-9">
		<section className="grid justify-items-center gap-2 pt-6 text-center">
			<h2 className="text-[30px] font-semibold tracking-tight text-balance">
				What do you want to clip today?
			</h2>
			<p className="text-sm text-dim">
				Paste a link or drop in videos. You get captioned shorts back.
			</p>
			<div className="mt-4 w-full max-w-[820px] text-left">{composer}</div>
		</section>
		{children}
	</Page>
);
