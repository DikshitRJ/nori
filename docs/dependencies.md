# Dependencies and reuse

The finance code uses Node built-ins and browser APIs. The three JSON files and the labelled cases use synthetic data. The source-location walker below is adapted from a cloned library. No third-party datasets, bank exports, external fonts or other teams’ submissions are included.

| Component | Use | License and upstream |
| --- | --- | --- |
| Node.js 24.19.0 | Server, matching, MCP transport and tests | [MIT with bundled third-party notices](https://github.com/nodejs/node/blob/v24.19.0/LICENSE) |
| TrueForge 0.189.0 | External agent runtime, REST session API, MCP client, native approval and session UI | [TrueFoundry, MIT](https://github.com/truefoundry/trueforge/blob/v0.189.0/LICENSE) · [notice](../notices/TrueForge-MIT.txt) · [npm release](https://www.npmjs.com/package/@truefoundry/trueforge/v/0.189.0) |
| Ollama 0.34.2 | Local OpenAI-compatible provider for TrueForge | [MIT](https://github.com/ollama/ollama/blob/v0.34.2/LICENSE) · [API](https://docs.ollama.com/api/openai-compatibility) |
| Qwen3.5 9B, Q4_K_M | Local model for tool selection and explanations | [Apache 2.0 model card](https://huggingface.co/Qwen/Qwen3.5-9B) · [Ollama distribution](https://ollama.com/library/qwen3.5:9b) |

## Source locations

[json-source-map 0.6.1](https://github.com/epoberezkin/json-source-map/tree/3e5886187624d662370a52a7e5e5e0d8d4aa4c05) by Evgeny Poberezkin, MIT. The [included notice](../notices/json-source-map-MIT.txt) is the original license. [Nori’s adapted walker](../src/vendor/source-map.js) uses the object, array, pointer escaping and position tracking logic from the cloned [index.js](https://github.com/epoberezkin/json-source-map/blob/3e5886187624d662370a52a7e5e5e0d8d4aa4c05/index.js). It uses native JSON.parse for values, checks duplicate decoded keys, bounds nesting, counts paired line endings once, and exports an ES module. Only the required parsing logic is included. No upstream serializer, dev packages or data are shipped.

## Runtime boundary

TrueForge provides the agent platform. The integration uses [its public APIs](https://trueforge.dev/api/use-agent) and [MCP support](https://trueforge.dev/mcp-servers). The runtime, its dependency tree, the model and inference service are installed separately. Their sources and weights are not redistributed here. The TrueForge notice is retained above. This notice applies to that component.

The setup command pins the direct TrueForge version and disables install scripts. Its transitive package versions may change on a new install. The model tag can change too. Check `ollama show qwen3.5:9b --license` and `ollama list` against the distribution before using a different release. Tested model ID prefix `56671c2ab938`.

Keep runtime and model notices with any separately redistributed copies. Review the [Apache 2.0 redistribution conditions](https://www.apache.org/licenses/LICENSE-2.0#redistribution) before packaging weights.
