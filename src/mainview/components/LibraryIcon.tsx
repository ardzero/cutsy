import icons from "../../../assets/reference-icons.json";
export function LibraryIcon({ name }: { name: keyof typeof icons }) {
	// Static MIT-licensed upstream paths, never user or AI input.
	return (
		<svg
			viewBox="0 0 256 256"
			aria-hidden="true"
			dangerouslySetInnerHTML={{ __html: icons[name] }}
		/>
	);
}
