import type { Account, Category, SessionUser } from "contract";
import type { Handler } from "./stub-api.ts";

export const USER: SessionUser = { name: "Prueba", email: "prueba@example.com" };

type Options = {
  /** Se llama en cada petición: la prueba puede cambiar la respuesta, o hacerla fallar con `fail()`. */
  accounts?: () => Account[] | Response;
  categories?: () => Category[] | Response;
};

/**
 * Lo que toda pantalla pide con la sesión abierta. Se reparte en `stubApi`, junto a lo propio de la prueba:
 * `stubApi({ ...signedInApi({ accounts: () => [CARD] }), "/templates": … })`.
 */
export const signedInApi = ({ accounts = () => [], categories = () => [] }: Options = {}): Record<
  "/session" | "/profile/photo" | "/accounts" | "/categories",
  Handler
> => ({
  "/session": () => ({ user: USER }),
  // Sin foto.
  "/profile/photo": () => undefined,
  "/accounts": () => {
    const answer = accounts();
    return answer instanceof Response ? answer : { accounts: answer };
  },
  "/categories": () => {
    const answer = categories();
    return answer instanceof Response ? answer : { categories: answer };
  },
});
