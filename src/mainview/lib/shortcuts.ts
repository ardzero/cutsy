import { useCallback, useSyncExternalStore } from "react";
import type { ShellCommand } from "../components/CommandPalette";
export function useShellShortcuts(commands: ShellCommand[]) {
	const subscribe = useCallback(() => {
		function keydown(event: KeyboardEvent) {
			if (event.defaultPrevented || event.repeat || !(event.metaKey || event.ctrlKey))
				return;
			const key = event.key.toLowerCase();
			const chord = (event.shiftKey ? "shift+" : "") + key;
			const bindings: Record<string, string> = {
				b: "sidebar",
				"\\": "sidebar",
				p: "commands",
				"shift+p": "commands",
				",": "settings",
				i: "import",
				"1": "workspace",
				"2": "library",
				"3": "creators",
			};
			const id = bindings[chord];
			const command = commands.find((command) => command.id === id);
			if (command) {
				event.preventDefault();
				command.run();
			}
		}
		window.addEventListener("keydown", keydown);
		return () => window.removeEventListener("keydown", keydown);
	}, [commands]);
	useSyncExternalStore(
		subscribe,
		() => null,
		() => null,
	);
}
