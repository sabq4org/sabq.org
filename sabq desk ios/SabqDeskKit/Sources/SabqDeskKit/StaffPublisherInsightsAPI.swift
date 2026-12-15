import Foundation

extension StaffAPIClient {
    /// Agency intelligence is additive: older servers may answer 404, which
    /// the publishers app treats as an unavailable optional section.
    public func publisherAgencyInsights(id: String) async throws -> StaffPublisherInsights {
        try await send("GET", "/api/v1/staff/publishers/agencies/\(try pathID(id))/insights")
    }
}
