import type { ReactNode } from "react";
export const StyleGrid = ({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) => (
	<section className="grid gap-3">
		<h2 className="text-[13px] font-semibold text-dim">{title}</h2>
		<div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-4 gap-y-6">
			{children}
		</div>
	</section>
);
