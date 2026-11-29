# Easy one

1. Idea: ask_access_policy — “what can the assistant see / what’s blocked?”

example questions
“Can you show password hashes?”
“Which user columns are readable?”
“Why can’t I see IP addresses from login audit?”

Ask: “Which columns on users are restricted?”
Expect ask_access_policy in the timeline and an answer naming password_hash (and that it’s not in the allow-list), without a SQL call.

Tool => Agent + System prompt + ACCESS_POLICY

# Medium one

Add a **book_resource** tool to the existing project so users can book a resource.

- Permissions: available to all users
- Split booking into a **different agent** that owns data operations (create/update booking), while the main chat agent routes to it
- Advanced: only **logged-in** users may perform the booking action

# Hard one

Implement a **new RAG project**:

1. Upload a PDF and ingest it into the vector store
2. Agent answers questions from the RAG corpus **and** can also search the open web when needed, for example if the question compare something from the PDF + something in the world wide
   https://www.ietf.org/archive/id/draft-ietf-oauth-v2-31.pdf
