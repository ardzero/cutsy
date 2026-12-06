import { api } from "../lib/api";
import { useLive } from "../lib/resource";

type Picture = { type: string; data: string };

// Discovery and campaign pictures arrive as "/api/discover/img?u=...&w=..." paths.
// The backend fetches them, so the page never talks to a third-party host itself.
const parsePicture = (path: string) => {
	if (!path.startsWith("/api/discover/img")) return null;
	const query = new URLSearchParams(path.split("?")[1] ?? "");
	const url = query.get("u");
	if (!url) return null;
	return { url, width: query.get("w") === "640" ? 640 : 160 } as const;
};

export const useRemoteImage = (path?: string | null) => {
	const target = path ? parsePicture(path) : null;
	const { data } = useLive(
		target ? `picture:${target.width}:${target.url}` : null,
		async () => {
			if (!target) return "";
			const picture = (await api.discovery({
				action: "image",
				url: target.url,
				width: target.width,
			})) as Picture | null;
			return picture ? `data:${picture.type};base64,${picture.data}` : "";
		},
	);
	if (path?.startsWith("data:")) return path;
	return data || undefined;
};
