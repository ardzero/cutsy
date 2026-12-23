import { Component, type ReactNode } from "react";
import { Button, Empty } from "./kit";

type Props = {
	children: ReactNode;
	fallback?: (error: Error, retry: () => void) => ReactNode;
};
type State = { error: Error | null };

/* Catches render and loading errors so one broken screen never blanks the app. */
export class ErrorBoundary extends Component<Props, State> {
	state: State = { error: null };
	static getDerivedStateFromError(error: Error): State {
		return { error };
	}
	handleRetry = () => this.setState({ error: null });
	render() {
		const { error } = this.state;
		if (!error) return this.props.children;
		if (this.props.fallback) return this.props.fallback(error, this.handleRetry);
		return (
			<div className="p-8">
				<Empty
					icon="warn"
					title="This part of Cutsy hit a problem"
					action={
						<Button size="sm" onClick={this.handleRetry}>
							Try again
						</Button>
					}
				>
					{error.message}
				</Empty>
			</div>
		);
	}
}
