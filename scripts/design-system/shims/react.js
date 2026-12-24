// React 18 de la página, con lo que el código usa de React 19.
const R = window.React;
export default R;
export const {
  Children,
  Component,
  Fragment,
  Profiler,
  PureComponent,
  StrictMode,
  Suspense,
  cloneElement,
  createContext,
  createElement,
  createRef,
  forwardRef,
  isValidElement,
  lazy,
  memo,
  startTransition,
  useCallback,
  useContext,
  useDebugValue,
  useDeferredValue,
  useEffect,
  useId,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  version,
} = R;
export function useEffectEvent(handler) {
  const latestRef = R.useRef(handler);
  R.useInsertionEffect(() => {
    latestRef.current = handler;
  });
  return R.useCallback((...args) => latestRef.current(...args), []);
}
