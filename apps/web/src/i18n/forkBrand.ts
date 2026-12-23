// Fork (Threadboard): vite.config.ts points the app's `gt-react` imports here, so upstream copy
// that names "T3 Code" renders "Threadboard" in every language. Source text and catalog keys stay
// upstream's: translations keep matching and upstream merges touch no strings. Variable values
// are never branded (see @t3tools/shared/forkBrand).
import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { brandResolved, brandText, shieldVariables } from "@t3tools/shared/forkBrand";
import * as GT from "gt-react";

export * from "gt-react";

export function brandCatalog(value: unknown): unknown {
  if (typeof value === "string") return brandText(value);
  if (Array.isArray(value)) return value.map(brandCatalog);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, brandCatalog(entry)]),
    );
  }
  return value;
}

// Only text and plain markup; <Var>, <Plural> and friends carry values, not copy.
function brandNode(node: ReactNode): ReactNode {
  if (typeof node === "string") return brandText(node);
  if (Array.isArray(node)) {
    const branded = node.map(brandNode);
    return branded.every((child, index) => child === node[index]) ? node : branded;
  }
  if (isValidElement(node) && (typeof node.type === "string" || node.type === Fragment)) {
    const element = node as ReactElement<{ children?: ReactNode }>;
    const children = element.props.children;
    const branded = brandNode(children);
    return branded === children ? element : cloneElement(element, undefined, ...asList(branded));
  }
  return node;
}

function asList(node: ReactNode): ReactNode[] {
  return Array.isArray(node) ? node : [node];
}

type TProps = Parameters<typeof GT.T>[0];

export function T({ children, ...props }: TProps) {
  // Other locales look children up by hash, so they keep upstream's text; brandCatalog covers them.
  const isSourceLocale = GT.useLocale() === GT.useDefaultLocale();
  const branded = isSourceLocale ? brandNode(children) : children;
  return createElement(GT.T, { ...props, children: branded } as TProps);
}

type Values = Record<string, unknown>;

function isPlainValues(value: unknown): value is Values {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function shield(value: unknown, values: string[]): unknown {
  return isPlainValues(value) ? shieldVariables(value, values) : value;
}

// A Msg carries its own values; its hash covers only the text, so shielding keeps the lookup.
function shieldMessage(message: unknown, values: string[]): unknown {
  return GT.isMsg(message)
    ? { ...message, values: shieldVariables(message.values, values) }
    : message;
}

const branded = new WeakMap<object, unknown>();

function memo<F extends object>(source: F, make: () => F): F {
  let wrapped = branded.get(source) as F | undefined;
  if (!wrapped) {
    wrapped = make();
    branded.set(source, wrapped);
  }
  return wrapped;
}

// gt`…`, gt(options)`…`, and the build's compiled gt({ $_hash, $_tree }, values) all pass here.
function brandGT(gt: GT.GT): GT.GT {
  return memo(gt, () => {
    const call = gt as unknown as (...args: unknown[]) => unknown;
    return ((first: unknown, ...rest: unknown[]) => {
      const values: string[] = [];
      const result = call(first, ...rest.map((value) => shield(value, values)));
      if (typeof result === "string") return brandResolved(result, values);
      if (typeof result === "function") return brandGT(result as GT.GT);
      return result;
    }) as unknown as GT.GT;
  });
}

function brandM(resolve: GT.M): GT.M {
  return memo(resolve, () => {
    const call = resolve as unknown as (message: unknown, values?: Values) => unknown;
    return ((message: unknown, options?: Values) => {
      const values: string[] = [];
      const result = call(shieldMessage(message, values), shieldVariables(options, values));
      return typeof result === "string" ? brandResolved(result, values) : result;
    }) as GT.M;
  });
}

export function useGT() {
  return brandGT(GT.useGT());
}

export function useMessages() {
  return brandM(GT.useMessages());
}

export const mSource = brandM(GT.mSource);

// Outside React: a resolver bound to the language on screen.
export const getMessages: typeof GT.getMessages = async () => brandM(await GT.getMessages());
export const getGT: typeof GT.getGT = async () => brandGT(await GT.getGT());

export const initializeGT: typeof GT.initializeGT = (config) => {
  const { loadTranslations } = config;
  return GT.initializeGT(
    loadTranslations
      ? {
          ...config,
          loadTranslations: async (locale) => brandCatalog(await loadTranslations(locale)),
        }
      : config,
  );
};
