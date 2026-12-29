import { useCallback, useEffect, useState } from "react";
import { errorText } from "../components/adminUi";

/**
 * Loads what a page shows: const { data, loading, error, reload, setData } = useLoad(fetchThings, "Couldn't load…").
 * `load` returns a promise and must stay the same function between renders (outside the
 * component, or in useCallback); when it changes, the page loads again. Old data stays while reloading.
 */
export default function useLoad(load, problem) {
  const [turn, setTurn] = useState(0);
  const [state, setState] = useState({ data: null, error: "" });

  useEffect(() => {
    let active = true;
    load().then(
      (data) => { if (active) setState({ data, error: "", load, turn }); },
      (err) => { if (active) setState((s) => ({ ...s, error: errorText(err, problem), load, turn })); },
    );
    return () => { active = false; };
  }, [load, problem, turn]);

  return {
    data: state.data,
    error: state.error,
    loading: state.load !== load || state.turn !== turn,
    reload: useCallback(() => setTurn((n) => n + 1), []),
    setData: useCallback((change) => setState((s) => ({ ...s, data: typeof change === "function" ? change(s.data) : change })), []),
  };
}
