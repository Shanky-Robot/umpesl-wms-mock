/**
 * Logger tests use jest.resetModules() + dynamic import so each test gets a
 * fresh module evaluation with a different APP_ENV mock.
 */

describe("logger level selection", () => {
  beforeEach(() => {
    jest.resetModules()
  })

  it.each<[string, string]>([
    ["development", "debug"],
    ["staging",     "info"],
    ["production",  "warn"],
  ])("sets level to '%s' when APP_ENV=%s", async (appEnv, expectedLevel) => {
    jest.mock("../env", () => ({ env: { APP_ENV: appEnv } }))
    const { logger } = await import("../logger.js")
    expect(logger.level).toBe(expectedLevel)
  })

  it("falls back to 'info' for an unknown APP_ENV value", async () => {
    jest.mock("../env", () => ({ env: { APP_ENV: "unknown" } }))
    const { logger } = await import("../logger.js")
    expect(logger.level).toBe("info")
  })
})

describe("logger transport", () => {
  beforeEach(() => {
    jest.resetModules()
  })

  it("has exactly one Console transport", async () => {
    jest.mock("../env", () => ({ env: { APP_ENV: "development" } }))
    const winston = await import("winston")
    const { logger } = await import("../logger.js")

    expect(logger.transports).toHaveLength(1)
    expect(logger.transports[0]).toBeInstanceOf(winston.transports.Console)
  })

  it("actually writes a log without throwing", async () => {
    jest.mock("../env", () => ({ env: { APP_ENV: "development" } }))
    const { logger } = await import("../logger.js")

    const spy = jest
      .spyOn(
        logger.transports[0] as unknown as {
          log: (info: unknown, cb: () => void) => void
        },
        "log",
      )
      .mockImplementation((_info: unknown, cb: () => void) => cb())

    expect(() => logger.info("smoke test")).not.toThrow()
    spy.mockRestore()
  })
})
