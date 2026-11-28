import { getTranslationsSnapshot, GTProvider, msg, Var } from "gt-react";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { T, useGT, useMessages } from "./forkBrand";

function Copy() {
  const gt = useGT();
  const m = useMessages();
  return (
    <>
      <p data-testid="jsx">
        <T>
          Welcome to T3 Code. <strong>T3 Code</strong> runs on <Var>{"T3 Code box"}</Var>.
        </T>
      </p>
      <p data-testid="gt">{gt("Use T3 Code in another app (MCP)")}</p>
      <p data-testid="m">{m(msg("Enjoying T3 Code?"))}</p>
    </>
  );
}

it("renders upstream's T3 Code copy as Threadboard, leaving variables alone", async () => {
  await using screen = await render(<Copy />, { router: false });

  await expect
    .element(screen.getByTestId("jsx"))
    .toHaveTextContent("Welcome to Threadboard. Threadboard runs on T3 Code box.");
  await expect
    .element(screen.getByTestId("gt"))
    .toHaveTextContent("Use Threadboard in another app (MCP)");
  await expect.element(screen.getByTestId("m")).toHaveTextContent("Enjoying Threadboard?");
});

it("brands translated strings too", async () => {
  const translations = await getTranslationsSnapshot("ja");
  await using screen = await render(
    <GTProvider locale="ja" translations={translations}>
      <Copy />
    </GTProvider>,
    { router: false },
  );

  await expect
    .element(screen.getByTestId("gt"))
    .toHaveTextContent("他のアプリで Threadboard を使用 (MCP)");
  await expect
    .element(screen.getByTestId("m"))
    .toHaveTextContent("Threadboard を気に入っていただけましたか？");
});
