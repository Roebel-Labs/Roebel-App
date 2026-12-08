import { test } from "node:test";
import assert from "node:assert/strict";
import { TOOLS } from "./roebel-read";
import { ROEBEL_TENANT } from "../tenants";
import type { HarnessContext } from "../types";

function ctx(tenant = ROEBEL_TENANT): HarnessContext {
  return { tenant, wallet: "0xabc", profile: null, threadId: "t", botId: "b", taskId: null, emitPart: () => {} } as HarnessContext;
}

test("review #2: Röbel data tools are not offered to another place's tenant", () => {
  const nb = ctx({ ...ROEBEL_TENANT, id: "place:13071107", name: "Neubrandenburg", ags: "13071107" });
  for (const t of TOOLS) {
    assert.ok(t.available, `${t.name} has an available gate`);
    assert.equal(t.available!(nb), false, `${t.name} hidden for Neubrandenburg`);
    assert.equal(t.available!(ctx()), true, `${t.name} offered in Röbel`);
  }
});
