import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { incidentCaseService } from "../../services/incidentCaseService";
import IncidentCaseRegisterPage from "./IncidentCaseRegisterPage";

jest.mock("../../contexts/AuthContext", () => ({
  useAuth: () => ({ currentUser: { uid: "test-editor" } }),
}));

jest.mock("../../services/incidentCaseService", () => ({
  incidentCaseService: {
    subscribeCases: (receive: (items: unknown[]) => void) => {
      receive([{
        id: "case-1",
        categoryId: "check",
        personName: "가상 작업자",
        birthDate: "2000-01-01",
        title: "안전장구 확인",
        record: "안전장구 확인",
      }]);
      return jest.fn();
    },
    subscribeCategories: (receive: (items: unknown[]) => void) => {
      receive([{ id: "check", name: "현장 점검", active: true, color: "#1e40af" }]);
      return jest.fn();
    },
    updateCase: jest.fn(),
    createCase: jest.fn(),
  },
}));

test("도구를 접어도 사건기록을 바로 수정하고 새 기록을 등록할 수 있다", async () => {
  render(<IncidentCaseRegisterPage />);
  const tools = screen.getByRole("button", { name: "엑셀 · 분류" });
  expect(tools).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(tools);
  expect(tools).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(tools);

  fireEvent.click(screen.getByRole("button", { name: "기록 수정 안전장구 확인" }));
  const record = screen.getByRole("textbox", { name: "기록" });
  fireEvent.change(record, { target: { value: "안전장구 반납" } });
  fireEvent.blur(record);
  await waitFor(() => expect(incidentCaseService.updateCase).toHaveBeenCalledWith(
    "case-1",
    expect.objectContaining({ personName: "가상 작업자", record: "안전장구 반납" }),
    "test-editor",
  ));

  fireEvent.click(screen.getByRole("button", { name: "행 추가" }));
  for (const [name, value] of [["이름", "가상 등록"], ["생년월일", "2001-01-01"], ["기록", "현장 점검"]]) {
    fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "등록" }));
  expect(await screen.findByText("기록을 등록했습니다.")).toBeInTheDocument();
  expect(incidentCaseService.createCase).toHaveBeenCalledWith(
    expect.objectContaining({ personName: "가상 등록", categoryId: "check", record: "현장 점검" }),
    "test-editor",
  );
});
