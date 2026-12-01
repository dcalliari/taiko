import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";

// Atende os links enviados por e-mail (confirmação e redefinição de senha) e
// os demais endpoints da biblioteca de autenticação.
export const { GET, POST } = toNextJsHandler(auth);
