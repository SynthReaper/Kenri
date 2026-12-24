//go:build js && wasm

package main

import (
	"syscall/js"
)

func optionalArgString(args []js.Value, index int) string {
	if len(args) <= index || args[index].IsUndefined() || args[index].IsNull() {
		return ""
	}
	return args[index].String()
}

func main() {
	js.Global().Set("kenriEvaluate", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < 3 {
			return marshalError("expected (rulepackJson, inputsJson, asOf[, optionsJson])")
		}
		return evalJSON(
			args[0].String(),
			args[1].String(),
			args[2].String(),
			optionalArgString(args, 3),
		)
	}))

	js.Global().Set("kenriScreen", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < 4 {
			return marshalError("expected (rulepacksJson, jurisdiction, inputsJson, asOf[, optionsJson])")
		}
		return screenJSON(
			args[0].String(),
			args[1].String(),
			args[2].String(),
			args[3].String(),
			optionalArgString(args, 4),
			false,
		)
	}))

	js.Global().Set("kenriScreenExplicit", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < 4 {
			return marshalError("expected (rulepacksJson, jurisdiction, inputsJson, asOf[, optionsJson])")
		}
		return screenJSON(
			args[0].String(),
			args[1].String(),
			args[2].String(),
			args[3].String(),
			optionalArgString(args, 4),
			true,
		)
	}))

	js.Global().Set("kenriSimulate", js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < 4 {
			return marshalError("expected (rulepackJson, inputsJson, from, to[, step])")
		}
		return simulateJSON(
			args[0].String(),
			args[1].String(),
			args[2].String(),
			args[3].String(),
			optionalArgString(args, 4),
		)
	}))

	select {}
}
