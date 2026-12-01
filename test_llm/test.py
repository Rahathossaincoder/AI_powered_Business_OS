from openai import OpenAI

client = OpenAI(
    base_url="http://localhost:8080/v1",
    api_key="lm-studio",
)

response = client.chat.completions.create(
    model="prem-1b-sql",
    messages=[
        {
            "role": "user",
            "content": "Explain Django ORM in two sentences."
        }
    ],
)

print(response.choices[0].message.content)