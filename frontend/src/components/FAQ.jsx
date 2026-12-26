import { useState } from "react";
import { Plus, Minus } from "lucide-react";

export default function FAQ({ items }) {
  const [activeIndex, setActiveIndex] = useState(0);

  return (
    <div className="faq-list">
      {items.map(([question, answer], index) => {
        const isOpen = activeIndex === index;
        return (
          <article className={`faq-item ${isOpen ? "faq-open" : ""}`} key={question}>
            <button className="faq-question" type="button" aria-expanded={isOpen} onClick={() => setActiveIndex(isOpen ? -1 : index)}>
              <span>{question}</span>{isOpen ? <Minus size={19} /> : <Plus size={19} />}
            </button>
            <div className="disclosure" aria-hidden={!isOpen}>
              <div><p className="faq-answer">{answer}</p></div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
