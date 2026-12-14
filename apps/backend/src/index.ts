import express from "express";
import { env } from "./env.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { notFoundHandler } from "./middleware/notFoundHandler.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { responseShape } from "./middleware/responseShape.js";
import { router } from "./routes/index.js";
import { startSweeps } from "./sweeps.js";

const app = express();

// A full import is larger than the default 100 KB.
app.use("/api/chart-of-accounts/import", express.json({ limit: "1mb" }));
app.use(express.json());
app.use(requestLogger);
app.use(responseShape);

app.use("/api", router);

app.use(notFoundHandler);
app.use(errorHandler);

app.set("json replacer", (_key: string, value: unknown) =>
  typeof value === "bigint" ? value.toString() : value,
);

app.listen(env.PORT, () => {
  console.log(`Server listening on port ${env.PORT}`);
  startSweeps();
});
