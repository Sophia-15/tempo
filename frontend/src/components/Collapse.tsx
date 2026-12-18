import { useEffect, useRef, useState, type ReactNode } from 'react';

export default function Collapse({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);

  // Follow changes in content height, including data that arrives after opening.
  useEffect(() => {
    const element = content.current;
    if (!element || !open) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);

  return (
    <div id={id} inert={!open} style={{ height: open ? height : 0 }}
      className={`overflow-hidden transition-[height,opacity] duration-250 ease-out motion-reduce:transition-none ${open ? 'opacity-100' : 'opacity-0'}`}>
      <div ref={content} className="flow-root">{children}</div>
    </div>
  );
}
