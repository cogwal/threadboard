// Fork (Threadboard): vite.config.ts points the app's `gt-react` imports here, so upstream copy
// that names "T3 Code" renders "Threadboard" in every language. Source text and catalog keys stay
// upstream's: translations keep matching and upstream merges touch no strings.
import {
  cloneElement,
  createElement,
  Fragment,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import * as GT from "gt-react";

export * from "gt-react";

const UPSTREAM_NAME = "T3 Code";
const FORK_NAME = "Threadboard";

export function brandText<V>(value: V): V {
  return typeof value === "string" && value.includes(UPSTREAM_NAME)
    ? (value.replaceAll(UPSTREAM_NAME, FORK_NAME) as V)
    : value;
}

function brandCatalog(value: unknown): unknown {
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
T._gtt = GT.T._gtt;

const brandedResolvers = new WeakMap<object, unknown>();

// Keeps the resolver's identity stable per GT resolver, so memoized callers don't re-render.
function brandResolver<F extends (...args: never[]) => unknown>(resolver: F): F {
  let branded = brandedResolvers.get(resolver) as F | undefined;
  if (!branded) {
    branded = ((...args: Parameters<F>) => brandText(resolver(...args))) as F;
    brandedResolvers.set(resolver, branded);
  }
  return branded;
}

export function useGT(messages?: Parameters<typeof GT.useGT>[0]) {
  return brandResolver(GT.useGT(messages));
}

export function useMessages(messages?: Parameters<typeof GT.useMessages>[0]) {
  return brandResolver(GT.useMessages(messages));
}

export const gtFallback: typeof GT.gtFallback = (...args) => brandText(GT.gtFallback(...args));

export const initializeGTSPA: typeof GT.initializeGTSPA = (config) => {
  const { loadTranslations } = config;
  return GT.initializeGTSPA(
    loadTranslations
      ? {
          ...config,
          loadTranslations: async (locale) => brandCatalog(await loadTranslations(locale)),
        }
      : config,
  );
};
