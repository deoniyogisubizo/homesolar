"use client";

import { useState, useEffect, FormEvent } from "react";
import Link from "next/link";
import { MessageSquare, Send, CheckCircle, Clock, User, Loader2 } from "lucide-react";
import type { ProductQuestion } from "@/types";

interface ProductQAProps {
  productId: string;
  customerId?: string | null;
  customerName?: string | null;
  autoPublish: boolean;
}

export function ProductQA({ productId, customerId, customerName, autoPublish }: Omit<ProductQAProps, 'productSlug'>) {
  const [questions, setQuestions] = useState<ProductQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [newQuestion, setNewQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 10;

  const fetchQuestions = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/products/qa?productId=${productId}&page=${page}&limit=${limit}&status=published`);
      const data = await response.json();
      if (data.ok) {
        setQuestions(data.questions);
        setTotal(data.total);
      }
    } catch {
      setError("Failed to load questions");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    fetchQuestions();
  }, [productId, page]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!newQuestion.trim() || newQuestion.trim().length < 10) {
      setError("Question must be at least 10 characters");
      return;
    }
    if (!customerId) {
      setError("Please log in to ask a question");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch(`/api/products/qa?productId=${productId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: newQuestion.trim(), customerId }),
      });
      const data = await response.json();
      if (data.ok) {
        setNewQuestion("");
        if (autoPublish) {
          setQuestions((prev) => [data.question, ...prev]);
          setTotal((prev) => prev + 1);
        }
      } else {
        setError(data.error ?? "Failed to submit question");
      }
    } catch {
      setError("Network error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="border border-line rounded-[8px] p-6 animate-pulse">
        <div className="h-6 w-1/4 bg-tile rounded mb-4" />
        <div className="h-4 w-full bg-tile rounded mb-2" />
        <div className="h-4 w-3/4 bg-tile rounded" />
      </div>
    );
  }

  const renderQuestions = () => {
    if (questions.length === 0) {
      return (
        <div className="p-8 text-center">
          <MessageSquare className="h-12 w-12 mx-auto text-muted" />
          <h3 className="mt-3 text-[14px] font-semibold text-ink">No questions yet</h3>
          <p className="mt-1 text-muted">Be the first to ask about this product.</p>
        </div>
      );
    }

    return (
      <>
        {questions.map((q) => (
          <div key={q.id} className="p-6">
            <div className="flex items-start gap-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[12px] text-muted mb-2">
                  {q.customerId ? (
                    <>
                      <User className="h-3.5 w-3.5" />
                      <span>{customerName || "Customer"}</span>
                    </>
                  ) : (
                    <span>Anonymous</span>
                  )}
                  <span>&#8226;</span>
                  <Clock className="h-3.5 w-3.5" />
                  <time>{new Date(q.askedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</time>
                  {q.status === "pending" && (
                    <span className="px-2 py-0.5 rounded-full bg-warning/10 text-warning text-[10px] font-medium">Pending</span>
                  )}
                </div>
                <p className="text-ink">{q.question}</p>
                {q.answer && (
                  <div className="mt-4 p-4 rounded-[6px] bg-success-pale border border-success/20">
                    <div className="flex items-center gap-2 text-[12px] text-success mb-2">
                      <CheckCircle className="h-3.5 w-3.5" />
                      <span>Answered by admin</span>
                      <span>&#8226;</span>
                      <Clock className="h-3.5 w-3.5" />
                      <time>{q.answeredAt ? new Date(q.answeredAt).toLocaleDateString("en-GB") : ""}</time>
                    </div>
                    <p className="text-ink">{q.answer}</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}
        {total > page * limit && (
          <div className="p-6 text-center">
            <button
              onClick={() => setPage((p) => p + 1)}
              className="h-10 px-6 rounded-[5px] border border-line text-ink font-semibold text-[13px] hover:bg-tile"
            >
              Load more
            </button>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="border border-line rounded-[8px] bg-white">
      <div className="px-6 py-4 border-b border-line">
        <h2 className="text-[16px] font-semibold text-ink flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-brand" />
          Questions & answers
          {total > 0 && <span className="text-[12px] font-normal text-muted">({total})</span>}
        </h2>
      </div>

      {customerId ? (
        <form onSubmit={handleSubmit} className="p-6 border-b border-line">
          <label className="block text-[13px] font-medium text-ink mb-2">Ask a question</label>
          <textarea
            value={newQuestion}
            onChange={(e) => setNewQuestion(e.target.value)}
            rows={3}
            placeholder="What would you like to know about this product?"
            className="w-full h-24 rounded-[4px] border border-line bg-white px-4 py-3 text-ink outline-none placeholder:text-muted focus:border-brand resize-none"
            disabled={submitting}
          />
          {error && <p className="mt-2 text-danger text-[13px]">{error}</p>}
          <div className="mt-3 flex items-center justify-end">
            <button
              type="submit"
              disabled={submitting || !newQuestion.trim() || newQuestion.trim().length < 10}
              className="h-10 px-6 rounded-[5px] bg-brand text-white font-semibold text-[13px] hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  Submit question
                </>
              )}
            </button>
          </div>
        </form>
      ) : (
        <div className="p-6 border-b border-line text-center">
          <p className="text-muted">Please <Link href="/login" className="text-brand hover:underline">log in</Link> to ask a question.</p>
        </div>
      )}

      <div className="divide-y divide-line">
        {renderQuestions()}
      </div>
    </div>
  );
}