//go:build js && wasm

package main

import (
	"strconv"
	"syscall/js"

	"github.com/SynthReaper/Kenri/packages/engine/wasmbridge"
)

func requireArgString(arg js.Value, index int) (value, errJSON string) {
	typeError := func() string {
		return wasmbridge.MarshalError("argument " + strconv.Itoa(index+1) + " must be a string")
	}
	// syscall/js can panic in Type itself for unsupported JS values such as BigInt.
	defer func() {
		if recover() != nil {
			errJSON = typeError()
		}
	}()
	if arg.Type() != js.TypeString {
		return "", typeError()
	}
	return arg.String(), ""
}

// Each export takes required strings followed by one optional string.
func stringFunc(required int, signature string, call func([]string) string) js.Func {
	return js.FuncOf(func(_ js.Value, args []js.Value) any {
		if len(args) < required {
			return wasmbridge.MarshalError("expected " + signature)
		}
		values := make([]string, required+1)
		for i := range values {
			if i == required && (len(args) == required || args[i].IsUndefined() || args[i].IsNull()) {
				break
			}
			value, errJSON := requireArgString(args[i], i)
			if errJSON != "" {
				return errJSON
			}
			values[i] = value
		}
		return call(values)
	})
}

func main() {
	js.Global().Set("kenriEvaluate", stringFunc(3, "(rulepackJson, inputsJson, asOf[, optionsJson])", func(args []string) string {
		return wasmbridge.EvalJSON(args[0], args[1], args[2], args[3])
	}))

	const screen = "(rulepacksJson, jurisdiction, inputsJson, asOf[, optionsJson])"
	js.Global().Set("kenriScreen", stringFunc(4, screen, func(args []string) string {
		return wasmbridge.ScreenJSON(args[0], args[1], args[2], args[3], args[4], false)
	}))
	js.Global().Set("kenriScreenExplicit", stringFunc(4, screen, func(args []string) string {
		return wasmbridge.ScreenJSON(args[0], args[1], args[2], args[3], args[4], true)
	}))

	js.Global().Set("kenriEvaluateBundle", stringFunc(3, "(rulepacksJson, inputsJson, asOf[, optionsJson])", func(args []string) string {
		return wasmbridge.EvaluateBundleJSON(args[0], args[1], args[2], args[3])
	}))

	js.Global().Set("kenriSimulate", stringFunc(4, "(rulepackJson, inputsJson, from, to[, step])", func(args []string) string {
		return wasmbridge.SimulateJSON(args[0], args[1], args[2], args[3], args[4])
	}))

	select {}
}
