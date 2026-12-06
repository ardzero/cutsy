import { api } from "../lib/api";
import { useLive } from "../lib/resource";
import { cx } from "../lib/cx";
import { Avatar } from "../ui/kit";
import { liveOn, type CreatorRow } from "./data";
import type { Picture } from "../../shared/profiles";

export const useCreatorPicture = (creator: CreatorRow, platform = "") => {
	const profile = platform ? creator.profiles?.[platform] : creator.profile;
	const hasPicture = Boolean(profile?.pic);
	const { data } = useLive(
		hasPicture ? `avatar:${creator.id}:${platform}:${profile?.at ?? 0}` : null,
		async () => {
			const picture = (await api.profile({
				action: "avatar",
				creatorId: creator.id,
				platform,
			})) as Picture | null;
			return picture ? `data:${picture.type};base64,${picture.data}` : "";
		},
	);
	return data || undefined;
};

export const CreatorAvatar = ({
	creator,
	className = "size-[26px] text-[11px]",
}: {
	creator: CreatorRow;
	className?: string;
}) => {
	const src = useCreatorPicture(creator);
	const live = Boolean(creator.live_job) || liveOn(creator).length > 0;
	return (
		<Avatar
			name={creator.name}
			src={src}
			className={cx(className, {
				"ring-2 ring-fg ring-offset-2 ring-offset-transparent": live,
			})}
		/>
	);
};
