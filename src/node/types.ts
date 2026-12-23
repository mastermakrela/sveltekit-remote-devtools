// Resolves each remote export's Input / Output types with the TypeScript checker.
// SvelteKit's public types already carry them as type arguments, e.g.
// `RemoteQueryFunction<Input, Output, Validated>` — so no inference of our own is needed.
import path from 'node:path';
import type { PropertyNode, RemoteFunctionTypes, TypeInfo, TypeNode } from './manifest.ts';
import type { Compiler, OpenCompiler, TsType } from './typescript.ts';

/** alias name → [inputIndex, outputIndex, validatedIndex] into `aliasTypeArguments` */
const kit_aliases: Record<string, [number, number, number]> = {
	RemoteQueryFunction: [0, 1, 2],
	RemoteLiveQueryFunction: [0, 1, 2],
	RemoteCommand: [0, 1, 0],
	RemoteForm: [0, 1, 0],
	RemotePrerenderFunction: [0, 1, 0]
};

const MAX_DEPTH = 8;

/** Returns types keyed by `<file>#<export>` */
export function extract_types(open: OpenCompiler, root: string, files: string[]) {
	const compiler = open(files.map((f) => path.join(root, f)));
	try {
		return walk(compiler, root, files);
	} finally {
		compiler.close();
	}
}

function walk(compiler: Compiler, root: string, files: string[]) {
	const { checker, text, TypeFlags } = compiler;
	const result = new Map<string, RemoteFunctionTypes>();
	const primitive =
		TypeFlags.String | TypeFlags.Number | TypeFlags.BigInt | TypeFlags.Null | TypeFlags.Undefined | TypeFlags.Void |
		TypeFlags.Any | TypeFlags.Unknown | TypeFlags.Never | TypeFlags.ESSymbol | TypeFlags.TemplateLiteral;

	const info = (type: TsType): TypeInfo => ({ text: text(type), tree: to_node(type, 0, new Set()) });

	// Named library types (Date, Map, File, ...) stay collapsed. Anonymous object types that merely
	// *originate* in node_modules — e.g. valibot's / zod's inferred `{ ... }` — are expanded.
	const external_name = (type: TsType) => {
		const symbol = type.getSymbol();
		return symbol && !symbol.name.startsWith('__') && compiler.is_external(symbol) ? symbol.name : undefined;
	};

	function to_node(type: TsType, depth: number, seen: Set<TsType>): TypeNode {
		const f = type.flags;

		if (f & TypeFlags.BooleanLiteral) return { kind: 'literal', value: text(type) === 'true' };
		if (f & TypeFlags.Boolean) return { kind: 'primitive', name: 'boolean' };
		if (f & (TypeFlags.StringLiteral | TypeFlags.NumberLiteral)) return { kind: 'literal', value: type.value as string | number };
		if (f & primitive) return { kind: 'primitive', name: text(type) };

		if (depth > MAX_DEPTH || seen.has(type)) return { kind: 'opaque', text: text(type) };
		const next = new Set(seen).add(type);
		const nested = (t: TsType) => to_node(t, depth + 1, next);

		if (f & TypeFlags.Union) {
			const members = compiler.members_of(type).map(nested);
			// `string | boolean` is represented as `string | false | true` — fold it back
			const t = members.findIndex((m) => m.kind === 'literal' && m.value === true);
			const fl = members.findIndex((m) => m.kind === 'literal' && m.value === false);
			if (t !== -1 && fl !== -1) {
				members.splice(Math.max(t, fl), 1);
				members.splice(Math.min(t, fl), 1, { kind: 'primitive', name: 'boolean' });
			}
			return members.length === 1 ? members[0] : { kind: 'union', types: members };
		}

		if (f & TypeFlags.Intersection) return { kind: 'intersection', types: compiler.members_of(type).map(nested) };

		if (checker.isTupleType(type)) {
			const target = compiler.tuple_target(type);
			// `TypeNode` has no optional or rest elements
			if (target.elementFlags.some((flag) => !(flag & compiler.ElementFlags.Required))) return { kind: 'opaque', text: text(type) };
			return { kind: 'tuple', readonly: target.readonly, elements: checker.getTypeArguments(type).map(nested) };
		}

		if (checker.isArrayType(type)) return { kind: 'array', element: nested(checker.getTypeArguments(type)[0]) };

		if (f & TypeFlags.Object) {
			// Date, Map, Set, File, URL, ... — keep by name (devalue serialises these natively)
			const builtin = external_name(type);
			if (builtin) {
				const args = type.objectFlags! & compiler.ObjectFlags.Reference ? checker.getTypeArguments(type) : [];
				return { kind: 'builtin', name: builtin, args: args.map(nested) };
			}

			// functions, and index signatures (`Record<string, X>`), which `TypeNode` cannot express
			if (type.getCallSignatures().length > 0 || checker.getIndexInfosOfType(type).length > 0) return { kind: 'opaque', text: text(type) };

			const properties: PropertyNode[] = checker.getPropertiesOfType(type).map((p) => {
				const optional = !!(p.flags & compiler.SymbolFlags.Optional);
				let property_type = nested(compiler.type_of(p));
				// `tags?: string[] | undefined` — the `?` already says it
				if (optional && property_type.kind === 'union') {
					const types = property_type.types.filter((t) => !(t.kind === 'primitive' && t.name === 'undefined'));
					property_type = types.length === 1 ? types[0] : { kind: 'union', types };
				}
				return { name: p.name, optional, type: property_type };
			});

			const name = compiler.alias_of(type)?.name ?? type.getSymbol()?.name;
			return { kind: 'object', name: name?.startsWith('__') ? undefined : name, properties };
		}

		return { kind: 'opaque', text: text(type) };
	}

	/** Unwrap Promise<T> / AsyncIterable<T> so `output` is what the client ends up holding */
	const unwrap = (type: TsType) =>
		['Promise', 'AsyncIterable'].includes(external_name(type) ?? '') ? (checker.getTypeArguments(type)[0] ?? type) : type;

	for (const file of files) {
		for (const symbol of compiler.exports_of(path.join(root, file)) ?? []) {
			if (!(symbol.flags & compiler.SymbolFlags.Value)) continue; // an exported type
			const type = compiler.type_of(symbol);
			const alias = compiler.alias_of(type);
			const indices = alias && kit_aliases[alias.name];

			if (indices && alias.args.length > 0) {
				// Kit 2 aliases carry fewer type arguments (no `Validated`), so each index may be absent
				const [i, o, v] = indices;
				const at = (index: number) => (alias.args[index] ? info(alias.args[index]) : null);
				result.set(`${file}#${symbol.name}`, {
					alias: alias.name,
					input: at(i),
					output: alias.args[o] ? info(unwrap(alias.args[o])) : null,
					validated: at(v)
				});
				continue;
			}

			// Fallback: user wrapped the function in their own type — read the call signature
			const signature = type.getCallSignatures()[0];
			const param = signature && compiler.parameters_of(signature)[0];
			result.set(`${file}#${symbol.name}`, {
				alias: alias?.name ?? null,
				input: param ? info(compiler.type_of(param)) : null,
				output: signature ? info(unwrap(signature.getReturnType())) : null,
				validated: null
			});
		}
	}

	return result;
}
