const EFFECT_HOOKS = new Set(["useEffect", "useLayoutEffect"]);

const noUnreasonedStateSync = {
	meta: {
		type: "suggestion",
		docs: {
			description: "Require an explicit reason for useEffect/useLayoutEffect calls.",
		},
		messages: {
			avoidEffect:
				'Avoid {{name}} unless syncing with an external system. Derive state in render, act in handlers, or justify with "// oxlint-disable-next-line cutsy/no-unreasoned-state-sync -- <why>".',
		},
	},
	create(context) {
		return {
			CallExpression(node) {
				const { callee } = node;
				let name = null;

				if (callee.type === "Identifier" && EFFECT_HOOKS.has(callee.name)) {
					name = callee.name;
				} else if (
					callee.type === "MemberExpression" &&
					!callee.computed &&
					callee.property.type === "Identifier" &&
					EFFECT_HOOKS.has(callee.property.name)
				) {
					name = callee.property.name;
				}

				if (!name) return;

				context.report({
					node: callee,
					messageId: "avoidEffect",
					data: { name },
				});
			},
		};
	},
};

export default {
	meta: {
		name: "cutsy",
	},
	rules: {
		"no-unreasoned-state-sync": noUnreasonedStateSync,
	},
};
