"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

const PARTICLE_COUNT = 180;

type GovernanceCore3DProps = {
  isStreaming?: boolean;
};

export default function GovernanceCore3D({ isStreaming = false }: GovernanceCore3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const streamingRef = useRef(isStreaming);
  streamingRef.current = isStreaming;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setClearAlpha(0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.appendChild(renderer.domElement);

    const silver = new THREE.Color(0xe8e8ee);
    const group = new THREE.Group();
    scene.add(group);

    const coreGeo = new THREE.IcosahedronGeometry(2.1, 1);
    const coreWire = new THREE.LineSegments(
      new THREE.WireframeGeometry(coreGeo),
      new THREE.LineBasicMaterial({ color: silver, transparent: true, opacity: 0.28 })
    );
    group.add(coreWire);

    const ringGeo1 = new THREE.TorusGeometry(3.1, 0.015, 16, 120);
    const ring1 = new THREE.Mesh(
      ringGeo1,
      new THREE.MeshBasicMaterial({ color: silver, transparent: true, opacity: 0.35 })
    );
    ring1.rotation.x = Math.PI * 0.28;
    ring1.rotation.y = Math.PI * 0.42;
    group.add(ring1);

    const ringGeo2 = new THREE.TorusGeometry(3.6, 0.01, 16, 120);
    const ring2 = new THREE.Mesh(
      ringGeo2,
      new THREE.MeshBasicMaterial({ color: silver, transparent: true, opacity: 0.22 })
    );
    ring2.rotation.x = Math.PI * 0.62;
    ring2.rotation.y = Math.PI * 0.18;
    group.add(ring2);

    const positions = new Float32Array(PARTICLE_COUNT * 3);
    const radius = 4.6;
    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const u = Math.random() * 2 - 1;
      const theta = Math.random() * Math.PI * 2;
      const r = radius * Math.sqrt(1 - u * u);
      const spread = Math.sqrt(1 - u * u);
      positions[i * 3 + 0] = r * Math.cos(theta) * spread * 1.15;
      positions[i * 3 + 1] = r * u;
      positions[i * 3 + 2] = r * Math.sin(theta) * spread * 1.15;
    }
    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const particles = new THREE.Points(
      particleGeo,
      new THREE.PointsMaterial({ color: silver, size: 0.045, transparent: true, opacity: 0.55, sizeAttenuation: true })
    );
    group.add(particles);

    const pointer = { x: 0, y: 0 };
    const smooth = { x: 0, y: 0 };
    const currentScale = { v: 1 };
    let speed = 1;
    let frame = 0;

    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      pointer.x = (e.clientX - rect.left) / rect.width - 0.5;
      pointer.y = (e.clientY - rect.top) / rect.height - 0.5;
    };
    const onPointerLeave = () => {
      pointer.x = 0;
      pointer.y = 0;
    };

    const resize = () => {
      const width = container.clientWidth || 1;
      const height = container.clientHeight || 1;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const animate = () => {
      frame = requestAnimationFrame(animate);
      smooth.x += (pointer.x - smooth.x) * 0.06;
      smooth.y += (pointer.y - smooth.y) * 0.06;

      const streaming = streamingRef.current;
      const targetScale = streaming ? 1.18 : 1;
      const targetSpeed = streaming ? 1.9 : 1;
      currentScale.v += (targetScale - currentScale.v) * 0.08;
      speed += (targetSpeed - speed) * 0.08;
      group.scale.setScalar(currentScale.v);

      group.rotation.x += (smooth.y * 0.45 - group.rotation.x) * 0.08;
      group.rotation.y += (smooth.x * 0.45 - group.rotation.y) * 0.08;

      coreWire.rotation.y -= 0.0035 * speed;
      coreWire.rotation.x += 0.0012 * speed;
      ring1.rotation.z += 0.0016 * speed;
      ring2.rotation.z -= 0.0011 * speed;
      particles.rotation.y += 0.0014 * speed;

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);

      group.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments || child instanceof THREE.Points) {
          child.geometry?.dispose?.();
          const material = child.material;
          if (Array.isArray(material)) material.forEach((m) => m.dispose());
          else material?.dispose();
        }
      });
      scene.clear();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) container.removeChild(renderer.domElement);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0"
      style={{ minHeight: "100%", width: "100%" }}
    />
  );
}