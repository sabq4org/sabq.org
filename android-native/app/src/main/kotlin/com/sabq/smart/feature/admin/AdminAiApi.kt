package com.sabq.smart.feature.admin

import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.util.concurrent.TimeUnit
import javax.inject.Qualifier
import javax.inject.Singleton
import kotlinx.serialization.Serializable
import retrofit2.Retrofit
import retrofit2.http.Body
import retrofit2.http.POST

/**
 * أدوات الذكاء في محرر المدير العام — مرآة iOS `AdminService`
 * (generate-all / edit-and-generate / proofread / auto-image). نفس مسارات
 * مسارات `/api/v1/admin/ai` التي يستخدمها iOS، بمهلة أطول لأن التوليد يأخذ دقيقة أو أكثر.
 */
interface AdminAiApi {
    @POST("api/v1/admin/ai/generate-all")
    suspend fun generateAll(@Body body: AdminContentBody): AdminGenerationResponse

    @POST("api/v1/admin/ai/edit-and-generate")
    suspend fun editAndGenerate(@Body body: AdminContentBody): AdminGenerationResponse

    @POST("api/v1/admin/ai/proofread")
    suspend fun proofread(@Body body: AdminContentBody): AdminProofreadResponse

    @POST("api/v1/admin/auto-image/generate")
    suspend fun autoImage(@Body body: AdminAutoImageBody): AdminImageGenResponse
}

@Serializable
data class AdminGenerationSeo(val metaTitle: String? = null, val metaDescription: String? = null)

@Serializable
data class AdminGenerationResult(
    val title: String? = null,
    val subtitle: String? = null,
    val summary: String? = null,
    val keywords: List<String>? = null,
    val seo: AdminGenerationSeo? = null,
    val categoryId: String? = null,
    val categoryName: String? = null,
    val content: String? = null,
)

@Serializable
data class AdminGenerationResponse(val result: AdminGenerationResult? = null)

@Serializable
data class AdminProofIssue(
    val original: String = "",
    val suggestion: String = "",
    val type: String? = null,
    val explanation: String? = null,
)

@Serializable
data class AdminProofreadResponse(val issues: List<AdminProofIssue>? = null)

@Serializable
data class AdminAutoImageBody(
    val articleId: String,
    val title: String,
    val content: String,
    val excerpt: String,
    val category: String,
    val articleType: String,
)

@Serializable
data class AdminImageGenResponse(val imageUrl: String? = null)

@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class AdminAiRetrofit

@Module
@InstallIn(SingletonComponent::class)
object AdminAiNetworkModule {
    /** نفس العميل الأساسي (التوثيق والاتصالات) بمهلة 180 ثانية لأدوات التوليد فقط. */
    @Provides
    @Singleton
    @AdminAiRetrofit
    fun provideAdminAiRetrofit(retrofit: Retrofit, okHttpClient: okhttp3.OkHttpClient): Retrofit {
        val longClient = okHttpClient.newBuilder()
            .readTimeout(180, TimeUnit.SECONDS)
            .writeTimeout(60, TimeUnit.SECONDS)
            .build()
        return retrofit.newBuilder().client(longClient).build()
    }

    @Provides
    @Singleton
    fun provideAdminAiApi(@AdminAiRetrofit retrofit: Retrofit): AdminAiApi = retrofit.create(AdminAiApi::class.java)
}
