"""Cog-Prompt regression gates. No server, GPU, or PromptLift dependency."""
import importlib.util
import io
import json
from pathlib import Path
import unittest
import urllib.error
from unittest.mock import Mock, patch

spec = importlib.util.spec_from_file_location(
    "cog_prompt", Path(__file__).resolve().parents[1] / "scripts" / "promptlift_local.py"
)
adapter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(adapter)


class DraftTests(unittest.TestCase):
    def response(self, body):
        result = Mock()
        result.__enter__ = Mock(return_value=result)
        result.__exit__ = Mock(return_value=False)
        result.read.return_value = json.dumps(body).encode()
        return result

    def test_default_model_and_only_request_and_memory_are_sent(self):
        opener = Mock(return_value=self.response({"response": "draft", "done": True}))
        result = adapter.complete("fix caps", "known context", env={}, opener=opener)
        req = opener.call_args.args[0]
        body = json.loads(req.data)
        self.assertEqual(body["model"], "custome-fable:latest")
        self.assertEqual(json.loads(body["prompt"]), {"request": "fix caps", "memory_context": "known context"})
        self.assertFalse(body["stream"])
        self.assertEqual(result["prompt"], "draft")
        self.assertEqual(opener.call_count, 1)
        self.assertEqual(opener.call_args.kwargs["timeout"], 240)

    def test_explicit_model_is_preserved_and_bare_host_works(self):
        opener = Mock(return_value=self.response({"response": "draft", "done": True}))
        result = adapter.complete("task", "", env={"COGAI_LOCAL_MODEL": "chosen:tag", "OLLAMA_HOST": "127.0.0.1:1234/"}, opener=opener)
        self.assertEqual(result["model"], "chosen:tag")
        self.assertEqual(opener.call_args.args[0].full_url, "http://127.0.0.1:1234/api/generate")

    def test_cpu_setting_preserves_model_and_remote_hosts_are_rejected(self):
        opener = Mock(return_value=self.response({"response": "draft", "done": True}))
        adapter.complete("task", "", env={"COGAI_PROMPT_NUM_GPU": "0"}, opener=opener)
        body = json.loads(opener.call_args.args[0].data)
        self.assertEqual(body["options"]["num_gpu"], 0)
        self.assertEqual(body["model"], adapter.DEFAULT_MODEL)
        for env in [{"OLLAMA_HOST": "https://example.com"}, {"COGAI_PROMPT_NUM_GPU": "bad"}, {"COGAI_PROMPT_NUM_GPU": "-1"},
                    {"COGAI_PROMPT_TIMEOUT_MS": "bad"}, {"COGAI_PROMPT_TIMEOUT_MS": "0"}]:
            with self.subTest(env=env), self.assertRaises(ValueError):
                adapter.complete("task", "", env=env, opener=opener)

    def test_unavailable_model_fails_without_fallback(self):
        opener = Mock(side_effect=urllib.error.HTTPError("url", 404, "missing", {}, io.BytesIO()))
        with self.assertRaisesRegex(RuntimeError, "not found.*COGAI_LOCAL_MODEL"):
            adapter.complete("task", "", env={"COGAI_LOCAL_MODEL": "missing"}, opener=opener)
        self.assertEqual(opener.call_count, 1)

    def test_empty_invalid_and_incomplete_responses_cannot_be_authorized(self):
        for body in [{"response": " ", "done": True}, {"response": "partial", "done": False},
                     {"response": "partial", "done": True, "done_reason": "length"},
                     {"response": None, "done": True}, [], {"error": "server failure"}]:
            with self.subTest(body=body), self.assertRaises(RuntimeError):
                adapter.complete("task", "", env={}, opener=Mock(return_value=self.response(body)))

    def test_bad_json_and_network_failure_are_clear(self):
        bad = self.response({})
        bad.read.return_value = b"not json"
        with self.assertRaisesRegex(RuntimeError, "invalid JSON"):
            adapter.complete("task", "", env={}, opener=Mock(return_value=bad))
        with self.assertRaisesRegex(RuntimeError, "Cannot reach local Ollama"):
            adapter.complete("task", "", env={}, opener=Mock(side_effect=urllib.error.URLError("offline")))

    def test_main_rejects_invalid_request_before_generation(self):
        for body in [{}, [], {"task": " "}, {"task": "task", "context": {}}]:
            with self.subTest(body=body), patch.object(adapter.sys, "stdin", io.StringIO(json.dumps(body))), patch.object(adapter, "complete") as complete:
                with self.assertRaises(ValueError):
                    adapter.main()
                complete.assert_not_called()


if __name__ == "__main__":
    unittest.main()
