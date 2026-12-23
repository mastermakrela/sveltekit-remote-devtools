// The part of the TypeScript API type extraction needs, on top of either compiler: the JavaScript one
// (TypeScript 5 and 6) or the native one (TypeScript 7.1+), whose `typescript/sync` talks to a child process.
import path from 'node:path';
import type * as TypeScript6 from '@typescript/typescript6';
import type * as TypeScript7 from 'typescript/sync';

export interface TsSymbol {
	name: string;
	flags: number;
}

export interface TsSignature {
	getReturnType(): TsType;
}

export interface TsType {
	flags: number;
	objectFlags?: number;
	/** string and number literals only */
	value?: unknown;
	getSymbol(): TsSymbol | undefined;
	getCallSignatures(): readonly TsSignature[];
}

type FlagName<Names extends string> = Record<Names, number>;

/** One type-checked program. Close it when done: with TypeScript 7 it owns a process. */
export interface Compiler {
	// the numbers differ between versions
	TypeFlags: FlagName<
		| 'BooleanLiteral' | 'Boolean' | 'StringLiteral' | 'NumberLiteral' | 'String' | 'Number' | 'BigInt' | 'Null' | 'Undefined'
		| 'Void' | 'Any' | 'Unknown' | 'Never' | 'ESSymbol' | 'TemplateLiteral' | 'Object' | 'Union' | 'Intersection'
	>;
	ObjectFlags: FlagName<'Reference'>;
	SymbolFlags: FlagName<'Optional' | 'Value'>;
	ElementFlags: FlagName<'Required'>;
	/** the calls both versions spell the same */
	checker: {
		isTupleType(type: TsType): boolean;
		isArrayType(type: TsType): boolean;
		getTypeArguments(type: TsType): readonly TsType[];
		getPropertiesOfType(type: TsType): readonly TsSymbol[];
		getIndexInfosOfType(type: TsType): readonly unknown[];
	};
	text(type: TsType): string;
	/** `null` when the file is not a module */
	exports_of(file: string): readonly TsSymbol[] | null;
	type_of(symbol: TsSymbol): TsType;
	alias_of(type: TsType): { name: string; args: readonly TsType[] } | null;
	/** Members of a union or an intersection */
	members_of(type: TsType): readonly TsType[];
	tuple_target(type: TsType): { readonly: boolean; elementFlags: readonly number[] };
	parameters_of(signature: TsSignature): readonly TsSymbol[];
	/** Declared by TypeScript's own lib files or by a package */
	is_external(symbol: TsSymbol): boolean;
	close(): void;
}

/** Type-checks the given files (absolute paths) with the app's tsconfig */
export type OpenCompiler = (files: string[]) => Compiler;

export async function load_compiler(root: string): Promise<OpenCompiler> {
	const ts = (await import('typescript')).default as unknown as typeof TypeScript6;
	if (typeof ts.createProgram === 'function') return typescript6(ts, root);
	const native = await import('typescript/sync').catch(() => {
		throw new Error(`TypeScript ${ts.version} has no compiler API; input/output types need TypeScript 5, 6 or 7.1+`);
	});
	return typescript7(native, root);
}

/** Ambient declaration files from the tsconfig matter too: Kit 2 declares `$app/server` in .svelte-kit/ambient.d.ts */
const ambient = (files: readonly string[]) => files.filter((f) => f.endsWith('.d.ts'));

export function typescript6(ts: typeof TypeScript6, root: string): OpenCompiler {
	const parsed = ts.getParsedCommandLineOfConfigFile(path.join(root, 'tsconfig.json'), {}, {
		...ts.sys,
		onUnRecoverableConfigFileDiagnostic: (d) => {
			throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n'));
		}
	});
	if (!parsed) throw new Error('Could not parse tsconfig.json');
	let program: TypeScript6.Program | undefined;

	return (files) => {
		// Passing the previous program lets TypeScript reuse unchanged source files (incremental-ish).
		const current = (program = ts.createProgram({
			rootNames: [...files, ...ambient(parsed.fileNames)],
			options: { ...parsed.options, noEmit: true },
			oldProgram: program
		}));
		const checker = current.getTypeChecker();
		return {
			...ts,
			checker: checker as unknown as Compiler['checker'],
			text: (type) => checker.typeToString(type as TypeScript6.Type, undefined, ts.TypeFormatFlags.NoTruncation),
			exports_of(file) {
				const source = current.getSourceFile(file);
				const module = source && checker.getSymbolAtLocation(source);
				return module ? checker.getExportsOfModule(module) : null;
			},
			// the location only matters for narrowing, which declarations have none of
			type_of: (symbol) => checker.getTypeOfSymbolAtLocation(symbol as TypeScript6.Symbol, current.getSourceFile(files[0])!),
			alias_of(type) {
				const { aliasSymbol, aliasTypeArguments } = type as TypeScript6.Type;
				return aliasSymbol ? { name: aliasSymbol.name, args: aliasTypeArguments ?? [] } : null;
			},
			members_of: (type) => (type as TypeScript6.UnionOrIntersectionType).types,
			tuple_target: (type) => (type as TypeScript6.TupleTypeReference).target,
			parameters_of: (signature) => (signature as TypeScript6.Signature).parameters,
			is_external: (symbol) =>
				!!(symbol as TypeScript6.Symbol).declarations?.some((d) => {
					const source = d.getSourceFile();
					return current.isSourceFileDefaultLibrary(source) || source.fileName.includes('/node_modules/');
				}),
			close() {}
		};
	};
}

function start(ts: typeof TypeScript7, root: string) {
	try {
		return new ts.API({ cwd: root });
	} catch (error) {
		if (!process.versions.bun) throw error;
		// `typescript/sync` reads the child's pipe through a Node internal that Bun lacks (7.1.2 on Bun 1.5)
		throw new Error('TypeScript 7 cannot be used from Bun; for input/output types run Vite with Node or install TypeScript 6', { cause: error });
	}
}

export function typescript7(ts: typeof TypeScript7, root: string): OpenCompiler {
	return (files) => {
		// Starting the process takes a few milliseconds, so each extraction gets its own: nothing to keep in sync
		// with the file system, nothing left running when Vite restarts.
		const api = start(ts, root);
		try {
			const config = path.join(root, 'tsconfig.json');
			const { options, fileNames } = api.parseConfigFile(config);
			const snapshot = api.createSnapshot({
				createPrograms: [{ rootFiles: [...files, ...ambient(fileNames)], compilerOptions: { ...options, noEmit: true } }]
			});
			const { checker } = snapshot.getProjects()[0];
			return {
				...ts,
				checker: checker as unknown as Compiler['checker'],
				text: (type) => checker.typeToString(type as TypeScript7.Type, undefined, ts.TypeFormatFlags.NoTruncation),
				exports_of(file) {
					const module = checker.getSymbolOfSourceFile(file);
					return module ? checker.getExportsOfModule(module) : null;
				},
				type_of: (symbol) => checker.getNonMissingTypeOfSymbol(symbol as TypeScript7.Symbol),
				alias_of(type) {
					const alias = (type as TypeScript7.Type).getAliasSymbol();
					return alias ? { name: alias.name, args: (type as TypeScript7.Type).getAliasTypeArguments() } : null;
				},
				members_of: (type) => (type as TypeScript7.UnionOrIntersectionType).getTypes(),
				tuple_target: (type) => (type as TypeScript7.TupleTypeReference).getTarget(),
				parameters_of: (signature) => (signature as TypeScript7.Signature).getParameters(),
				// lib files ship in a platform package, so they are in node_modules as well
				is_external: (symbol) => (symbol as TypeScript7.Symbol).declarations.some((d) => d.path.includes('/node_modules/')),
				close: () => api.close()
			};
		} catch (error) {
			api.close();
			throw error;
		}
	};
}
