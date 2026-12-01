import { Dialog, DialogBackdrop } from "@ui-sdk/react/dialog";
import {
	Command,
	CommandInput,
	CommandEmpty,
	CommandList,
	CommandItem,
} from "@ui-sdk/react/command";
import { DialogFrame } from "./DialogFrame";
export interface ShellCommand {
	id: string;
	label: string;
	shortcut: string;
	run: () => void;
}
export function CommandPalette({
	open,
	setOpen,
	commands,
}: {
	open: boolean;
	setOpen: (open: boolean) => void;
	commands: ShellCommand[];
}) {
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<DialogBackdrop className="dialog-backdrop" />
			<DialogFrame title="Search Cutsy" className="command-palette">
				<Command
					onAction={(value) => {
						commands.find((command) => command.id === value)?.run();
						setOpen(false);
					}}
				>
					<CommandInput
						aria-label="Search Cutsy commands"
						placeholder="Search pages and actions…"
					/>
					<CommandEmpty>No matching commands.</CommandEmpty>
					<CommandList>
						{commands.map((command) => (
							<CommandItem value={command.id} key={command.id}>
								<span>{command.label}</span>
								<kbd>{command.shortcut}</kbd>
							</CommandItem>
						))}
					</CommandList>
				</Command>
			</DialogFrame>
		</Dialog>
	);
}
