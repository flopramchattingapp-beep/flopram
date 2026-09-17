import { describe, it, expect } from "vitest";
import {
  pushHardwareBackHandler,
  popHardwareBackHandler,
  hardwareBackDepth,
} from "../lib/hardwareBack";

describe("hardwareBack dispatcher", () => {
  it("starts empty and reports depth", () => {
    while (popHardwareBackHandler()) {}
    expect(hardwareBackDepth()).toBe(0);
    expect(popHardwareBackHandler()).toBe(false);
  });

  it("pops LIFO: innermost sheet first", () => {
    while (popHardwareBackHandler()) {}
    const order: string[] = [];
    pushHardwareBackHandler(() => order.push("screen"));
    pushHardwareBackHandler(() => order.push("sheet"));
    expect(hardwareBackDepth()).toBe(2);
    expect(popHardwareBackHandler()).toBe(true);
    expect(order).toEqual(["sheet"]);
    expect(popHardwareBackHandler()).toBe(true);
    expect(order).toEqual(["sheet", "screen"]);
    expect(popHardwareBackHandler()).toBe(false);
  });

  it("unregister removes without running", () => {
    while (popHardwareBackHandler()) {}
    let ran = false;
    const remove = pushHardwareBackHandler(() => {
      ran = true;
    });
    remove();
    remove(); // double-remove is safe
    expect(hardwareBackDepth()).toBe(0);
    expect(popHardwareBackHandler()).toBe(false);
    expect(ran).toBe(false);
  });

  it("a throwing dismiss never breaks the chain", () => {
    while (popHardwareBackHandler()) {}
    pushHardwareBackHandler(() => {});
    pushHardwareBackHandler(() => {
      throw new Error("sheet gone");
    });
    expect(popHardwareBackHandler()).toBe(true);
    expect(popHardwareBackHandler()).toBe(true);
    expect(popHardwareBackHandler()).toBe(false);
  });
});
