// En React 19 `ref` es una propiedad más y un contexto es su propio proveedor. En 18 hay que traducirlo.
const R = window.React;
const CONTEXT = Symbol.for("react.context");
const withRef = new WeakMap();
function typeFor(type, props) {
  if (type && type.$$typeof === CONTEXT) return type.Provider;
  if (typeof type !== "function" || props.ref == null || type.prototype?.isReactComponent)
    return type;
  let wrapped = withRef.get(type);
  if (!wrapped) {
    wrapped = R.forwardRef((own, ref) => type({ ...own, ref }));
    withRef.set(type, wrapped);
  }
  return wrapped;
}
export const Fragment = R.Fragment;
export function jsx(type, props, key) {
  const { children, ...rest } = props;
  if (key !== undefined) rest.key = key;
  const real = typeFor(type, props);
  if (children === undefined) return R.createElement(real, rest);
  return R.createElement(real, rest, children);
}
export function jsxs(type, props, key) {
  const { children, ...rest } = props;
  if (key !== undefined) rest.key = key;
  return R.createElement(typeFor(type, props), rest, ...children);
}
