// Creates .env from .env.example on first setup (never overwrites an existing one).
import { copyFileSync, existsSync } from "node:fs";

if (existsSync(".env")) {
  console.log(".env already exists, leaving it as is");
} else {
  copyFileSync(".env.example", ".env");
  console.log("Created .env from .env.example. Set OPENROUTER_API_KEY and JWT_SECRET in it.");
}
