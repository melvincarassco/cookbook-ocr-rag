import os

import gradio as gr
from huggingface_hub import InferenceClient

MODEL_ID = os.getenv("HF_MODEL_ID", "melvincarassco/chef-flavor-qwen2.5-3b")
HF_TOKEN = os.getenv("HF_TOKEN")

client = InferenceClient(model=MODEL_ID, token=HF_TOKEN)

SYSTEM_PROMPT = (
    "You are a helpful culinary flavor and ingredient pairing expert trained on "
    "The CookBook of Ingredients. Provide clear flavor notes, classic and surprising "
    "pairings, practical substitutes, and concise cooking tips."
)


def respond(message: str, history: list[dict[str, str]]) -> str:
    messages: list[dict[str, str]] = [{"role": "system", "content": SYSTEM_PROMPT}]
    for turn in history:
        role = turn.get("role")
        content = turn.get("content")
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": message})

    try:
        response = client.chat_completion(
            messages=messages,
            max_tokens=350,
            temperature=0.3,
        )
        return response.choices[0].message.content or "No response generated."
    except Exception as exc:
        return (
            f"Cloud inference endpoint is warming up or requires an HF_TOKEN Space secret. "
            f"Details: {exc}"
        )


demo = gr.ChatInterface(
    fn=respond,
    type="messages",
    title="Chef Flavor AI (Qwen2.5-3B Fine-Tuned)",
    description=(
        "Ask about flavor pairings, ingredient substitutes, and culinary techniques grounded in "
        "The CookBook of Ingredients. Model: melvincarassco/chef-flavor-qwen2.5-3b"
    ),
    examples=[
        "What are classic and surprising flavor pairings for Saffron?",
        "What flavor note does lemon juice bring out in oysters?",
        "Suggest substitutes for Atlantic salmon in a poached dish.",
        "Why do Cardamom and Mango pair well together?",
    ],
)

if __name__ == "__main__":
    demo.launch()
