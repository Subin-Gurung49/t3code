import { describe, expect, it } from "vite-plus/test";

import {
  androidPrebuildMarker,
  shouldCleanAndroidPrebuild,
  uploadedReleaseAssetDigest,
  type AndroidPrebuildMarker,
} from "./mobile-android-release.ts";

describe("Android prebuild clean decision", () => {
  const fingerprint = "a".repeat(64);
  const previous = androidPrebuildMarker({
    fingerprint,
    versionCode: "31",
    channel: "preview",
  });
  const current: AndroidPrebuildMarker = {
    fingerprint,
    versionCode: "32",
    channel: "preview",
  };

  it("prebuilds incrementally when only the versionCode changes", () => {
    expect(
      shouldCleanAndroidPrebuild({
        androidExists: true,
        previousMarker: previous,
        current,
      }),
    ).toBe(false);
  });

  it("cleans when native inputs, channel, or the marker change", () => {
    expect(
      shouldCleanAndroidPrebuild({ androidExists: false, previousMarker: previous, current }),
    ).toBe(true);
    expect(
      shouldCleanAndroidPrebuild({
        androidExists: true,
        previousMarker: previous,
        current: { ...current, fingerprint: "b".repeat(64) },
      }),
    ).toBe(true);
    expect(
      shouldCleanAndroidPrebuild({
        androidExists: true,
        previousMarker: previous,
        current: { ...current, channel: "production" },
      }),
    ).toBe(true);
    expect(shouldCleanAndroidPrebuild({ androidExists: true, previousMarker: null, current })).toBe(
      true,
    );
    expect(
      shouldCleanAndroidPrebuild({
        androidExists: true,
        previousMarker: "not a marker",
        current,
      }),
    ).toBe(true);
  });
});

describe("uploadedReleaseAssetDigest", () => {
  it("reads the APK digest from the gh release view response", () => {
    const digest = "sha256:c6a5d82e115206ef6915306b35ba4c995840448b07cc68b1d800e3ae1f564082";
    const stdout = JSON.stringify({
      assets: [
        { digest: "sha256:other", name: "other.apk" },
        { digest, name: "t3-code-preview.apk" },
      ],
    });

    expect(uploadedReleaseAssetDigest(stdout, "t3-code-preview.apk")).toBe(digest);
  });

  it("rejects a response without an asset list", () => {
    expect(() => uploadedReleaseAssetDigest('{"tagName":"android-preview-24"}', "app.apk")).toThrow(
      "invalid release asset list",
    );
  });
});
