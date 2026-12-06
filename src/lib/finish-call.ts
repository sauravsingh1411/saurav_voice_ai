import { generateCallSummary } from "./agent";
import { getCall, getPersona, updateCall } from "./store";
import { deliverCallBrief } from "./whatsapp";

export async function finishCall(callId: string) {
  const call = await getCall(callId);
  if (!call) {
    return {
      error: "Call not found",
      status: 404 as const,
    };
  }

  if (call.status === "completed" && call.summary) {
    return {
      call,
      delivery: {
        status: call.whatsappStatus,
        body: call.whatsappPreview || "",
        note:
          call.whatsappStatus === "mocked"
            ? "Brief already saved in Twin inbox."
            : undefined,
      },
    };
  }

  const persona = await getPersona();
  const { summary } = await generateCallSummary({
    persona,
    transcript: call.transcript,
    from: call.from,
  });

  const updated = await updateCall(callId, {
    status: "completed",
    endedAt: new Date().toISOString(),
    summary,
  });

  const delivery = await deliverCallBrief({
    callId,
    from: call.from,
    summary,
    transcript: call.transcript,
  });

  return {
    call: (await getCall(callId)) ?? updated,
    delivery,
  };
}
