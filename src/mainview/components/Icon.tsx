import { HugeiconsIcon } from "@hugeicons/react";
import {
	SidebarLeftIcon,
	DashboardSquare01Icon,
	FolderLibraryIcon,
	UserGroupIcon,
	Settings01Icon,
	Video01Icon,
	PlayIcon,
	Add01Icon,
	ScissorIcon,
	ArtificialIntelligence01Icon,
} from "@hugeicons/core-free-icons";
const icons = {
	sidebar: SidebarLeftIcon,
	workspace: DashboardSquare01Icon,
	library: FolderLibraryIcon,
	creators: UserGroupIcon,
	settings: Settings01Icon,
	video: Video01Icon,
	play: PlayIcon,
	add: Add01Icon,
	cut: ScissorIcon,
	ai: ArtificialIntelligence01Icon,
};
export function Icon({ name, size = 20 }: { name: keyof typeof icons; size?: number }) {
	return (
		<HugeiconsIcon icon={icons[name]} size={size} strokeWidth={1.7} aria-hidden="true" />
	);
}
