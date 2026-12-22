import { getTranslationsSnapshot, GTProvider, msg, Var } from "gt-react";
import { expect, it } from "vite-plus/test";

import { render } from "../../test/render";
import { getMessages, mSource, T, useGT, useMessages } from "./forkBrand";

const host = "T3 Code box";

function Copy() {
  const gt = useGT();
  const m = useMessages();
  // What the production build compiles gt`Update T3 Code on ${{ host }}.` into.
  const compiled = gt as unknown as (options: object, values: object) => string;
  return (
    <>
      <p data-testid="jsx">
        <T>
          Welcome to T3 Code. <strong>T3 Code</strong> runs on <Var>{"T3 Code box"}</Var>.
        </T>
      </p>
      <p data-testid="gt">{gt`Use T3 Code in another app (MCP)`}</p>
      <p data-testid="m">{m(msg("Enjoying T3 Code?"))}</p>
      <p data-testid="gt-var">{gt`Update T3 Code on ${{ host }}.`}</p>
      <p data-testid="msg-var">{m(msg`Update T3 Code on ${{ host }}.`)}</p>
      <p data-testid="compiled">
        {compiled(
          { $_hash: "2cdb53a074eaf3e2", $_tree: ["Update T3 Code on ", ["host"], "."] },
          { host },
        )}
      </p>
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
  for (const id of ["gt-var", "msg-var", "compiled"]) {
    await expect
      .element(screen.getByTestId(id))
      .toHaveTextContent("Update Threadboard on T3 Code box.");
  }
});

it("leaves variable values alone in the source-text formatter", () => {
  const title = "Fix T3 Code crash";
  const path = "/Users/me/T3 Code/app.ts";
  expect(mSource(msg`Delete thread "${{ title }}" from T3 Code?`)).toBe(
    'Delete thread "Fix T3 Code crash" from Threadboard?',
  );
  expect(mSource(msg`Open ${{ path }} in T3 Code`)).toBe(
    "Open /Users/me/T3 Code/app.ts in Threadboard",
  );
});

it("brands messages resolved outside React", async () => {
  const m = await getMessages();
  expect(m(msg`Update T3 Code on ${{ host }}.`)).toBe("Update Threadboard on T3 Code box.");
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
  for (const id of ["gt-var", "msg-var", "compiled"]) {
    await expect
      .element(screen.getByTestId(id))
      .toHaveTextContent("T3 Code box の Threadboard を更新してください。");
  }
});
